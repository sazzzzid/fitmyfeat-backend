import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { readApiAccess } from '../../infrastructure/telemetry/platform-telemetry.js';
import { logSecurityEvent } from '../../infrastructure/telemetry/security-events.js';
import { ORGANIZATION_NOT_FOUND } from '../organizations/organization-rules.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import {
  ROLE_FACTS_SELECT,
  assertRoleAuthority,
} from '../access-control/role-authority.js';
import {
  SESSION_NOT_FOUND,
  isRepeatedFailure,
  parseCategory,
  parseLoginResult,
  parseResourceId,
  type AuditCategory,
} from './audit-rules.js';

const RECENT = 50;
const USER_NOT_FOUND = 'User was not found';

const PERMISSION_ACTIONS = [
  'role_created',
  'role_updated',
  'role_permission_changed',
  'role_group_applied',
  'role_deleted',
  'permission_group_updated',
];
const TENANT_ACTIONS = [
  'organization_activated',
  'organization_deactivated',
  'organization_suspended',
  'organization_restored',
  'organization_archived',
];

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async logs(query: { category?: string; gymId?: string }) {
    const category = parseCategory(query.category);
    const where = categoryWhere(category);
    if (query.gymId) {
      where.gymId = parseResourceId(query.gymId);
    }
    return { entries: await this.readLogs(where) };
  }

  async organizationActivity(actorId: string, gymId: string) {
    const id = await this.requireGym(gymId);
    await this.recordView(actorId, 'organization', id);
    return { entries: await this.readLogs({ gymId: id }) };
  }

  async logins(query: { result?: string }) {
    const result = parseLoginResult(query.result);
    const rows = await this.prisma.userLogin.findMany({
      where: result ? { result } : undefined,
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { user: { select: { email: true } } },
    });
    return {
      logins: rows.map((row) => ({
        id: row.id,
        result: row.result,
        email: row.user.email,
        createdAt: row.createdAt,
      })),
    };
  }

  async userLogins(actorId: string, userId: string) {
    const id = await this.requireUser(userId);
    await this.recordView(actorId, 'user', id);
    const rows = await this.prisma.userLogin.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'desc' },
      take: RECENT,
    });
    return {
      logins: rows.map((row) => ({
        id: row.id,
        result: row.result,
        createdAt: row.createdAt,
      })),
    };
  }

  async alerts() {
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const grouped = await this.prisma.userLogin.groupBy({
      by: ['userId'],
      where: { result: 'invalid_credentials', createdAt: { gte: since } },
      _count: { _all: true },
    });
    const repeated = grouped.filter((row) =>
      isRepeatedFailure(row._count._all),
    );
    const users = await this.prisma.userAccount.findMany({
      where: { id: { in: repeated.map((row) => row.userId) } },
      select: { id: true, email: true },
    });
    const emailOf = new Map(users.map((user) => [user.id, user.email]));
    const recent = await this.prisma.userLogin.findMany({
      where: {
        result: { in: ['locked', 'disabled'] },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { user: { select: { email: true } } },
    });
    return {
      alerts: [
        ...repeated.map((row) => ({
          kind: 'repeated_failed_sign_in' as const,
          email: emailOf.get(row.userId) ?? null,
          count: row._count._all,
          windowMinutes: 60,
        })),
        ...recent.map((row) => ({
          kind:
            row.result === 'locked'
              ? ('locked_sign_in' as const)
              : ('disabled_sign_in' as const),
          email: row.user.email,
          createdAt: row.createdAt,
        })),
      ].slice(0, RECENT),
    };
  }

  async sessions() {
    const rows = await this.prisma.userSession.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { user: { select: { email: true } } },
    });
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        email: row.user.email,
        createdAt: row.createdAt,
        revokedAt: row.revokedAt,
      })),
    };
  }

  async revokeSession(actorId: string, sessionId: string) {
    const id = parseResourceId(sessionId);
    const session = await this.prisma.userSession.findFirst({
      where: { id, revokedAt: null },
      select: {
        userId: true,
        user: { select: { role: { select: ROLE_FACTS_SELECT } } },
      },
    });
    if (!session) {
      throw new NotFoundException(SESSION_NOT_FOUND);
    }
    if (session.userId !== actorId) {
      await assertRoleAuthority(this.prisma, {
        actorId,
        targetUserId: session.userId,
        roles: [session.user.role],
        action: 'revoke_session',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.userSession.updateMany({
        where: { id, userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (updated.count !== 1) {
        throw new NotFoundException(SESSION_NOT_FOUND);
      }
      await tx.auditLog.create({
        data: {
          actorUserId: actorId,
          action: 'session_revoked',
          targetType: 'session',
          targetId: id,
          detail: {},
        },
      });
    });
    logSecurityEvent('session_revoked', {
      actorUserId: actorId,
      targetUserId: session.userId,
      sessionId: id,
    });
    return { revoked: true };
  }

  apiAccess() {
    return readApiAccess();
  }

  async dataAccess() {
    const rows = await this.prisma.platformDataAccess.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return {
      records: rows.map((row) => ({
        id: row.id,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        action: 'view' as const,
        actorEmail: row.actor.email,
        createdAt: row.createdAt,
      })),
    };
  }

  private async readLogs(where: Prisma.AuditLogWhereInput) {
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      gymId: row.gymId,
      actorEmail: row.actor.email,
      detail: row.detail,
      createdAt: row.createdAt,
    }));
  }

  private async recordView(
    actorId: string,
    resourceType: 'organization' | 'user',
    resourceId: string,
  ) {
    await this.prisma.platformDataAccess.create({
      data: { actorUserId: actorId, resourceType, resourceId },
    });
  }

  private async requireGym(id: string) {
    const gymId = parseResourceId(id);
    const gym = await this.prisma.gym.findUnique({ where: { id: gymId } });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    return gymId;
  }

  private async requireUser(id: string) {
    const userId = parseResourceId(id);
    const user = await this.prisma.userAccount.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException(USER_NOT_FOUND);
    }
    return userId;
  }
}

function categoryWhere(category: AuditCategory): Prisma.AuditLogWhereInput {
  if (category === 'platform') {
    return { gymId: null };
  }
  if (category === 'organization') {
    return { targetType: 'organization' };
  }
  if (category === 'permission') {
    return { action: { in: PERMISSION_ACTIONS } };
  }
  if (category === 'tenant') {
    return { action: { in: TENANT_ACTIONS } };
  }
  if (category === 'subscription') {
    return { targetType: 'subscription' };
  }
  if (category === 'support') {
    return { targetType: 'support' };
  }
  return {};
}
