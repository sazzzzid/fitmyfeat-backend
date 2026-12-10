import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  GYM_FEATURE_PERMISSIONS,
  isGymFeaturePermission,
} from '../../access-control/permissions.js';
import { ROLE_NAMES } from '../../access-control/role-names.js';
import type { PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import { pageBody } from '../../../shared/http/pagination/list-query.js';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { GYM_PERMISSION_INVALID } from './dto/update-gym-permission.dto.js';

const GYM_NOT_FOUND = 'Gym was not found';
const NOT_INITIALIZED = 'Gym permissions are not initialized';
const PERMISSION_DISABLED = 'Permission is disabled';
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class GymPermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actorId: string, gymId: string) {
    await this.requireSuperAdmin(actorId);
    await this.requireInitialized(gymId);
    const rows = await this.prisma.gymFeaturePermission.findMany({
      where: { gymId },
    });
    return {
      gymId,
      permissions: GYM_FEATURE_PERMISSIONS.map((permission) => ({
        permission,
        enabled: rows.find((row) => row.permission === permission)?.enabled === true,
      })),
    };
  }

  async update(actorId: string, gymId: string, permission: unknown, enabled: unknown) {
    await this.requireSuperAdmin(actorId);
    if (
      typeof permission !== 'string' ||
      !isGymFeaturePermission(permission) ||
      typeof enabled !== 'boolean'
    ) {
      throw new BadRequestException(GYM_PERMISSION_INVALID);
    }
    return this.prisma.$transaction(async (tx) => {
      await this.requireInitialized(gymId, tx);
      const current = await tx.gymFeaturePermission.findUnique({
        where: { gymId_permission: { gymId, permission } },
      });
      if (!current) {
        throw new ConflictException(NOT_INITIALIZED);
      }
      if (current.enabled === enabled) {
        return { gymId, permission, enabled };
      }
      const updated = await tx.gymFeaturePermission.update({
        where: { id: current.id },
        data: { enabled, updatedBy: actorId },
      });
      await tx.auditLog.create({
        data: {
          gymId,
          actorUserId: actorId,
          action: 'gym_feature_permission_changed',
          targetType: 'gym_feature_permission',
          targetId: updated.id,
          detail: {
            permission,
            oldValue: current.enabled,
            newValue: enabled,
          },
        },
      });
      return { gymId, permission, enabled: updated.enabled };
    });
  }

  async audit(actorId: string, gymId: string, query: PageQueryDto) {
    await this.requireSuperAdmin(actorId);
    await this.requireGym(gymId);
    const rows = await this.prisma.auditLog.findMany({
      where: { gymId, targetType: 'gym_feature_permission' },
      include: { actor: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const entries = rows.map((row) => {
      const detail = auditDetail(row.detail);
      return {
        id: row.id,
        gymId,
        actorEmail: row.actor.email,
        action: row.action,
        permission: detail.permission,
        oldValue: detail.oldValue,
        newValue: detail.newValue,
        createdAt: row.createdAt.toISOString(),
      };
    });
    return pageBody('entries', entries, query.limit, query.cursor, (row) => row.id);
  }

  private async requireSuperAdmin(actorId: string): Promise<void> {
    const account = await this.prisma.userAccount.findUnique({
      where: { id: actorId },
      select: { role: { select: { name: true } } },
    });
    if (account?.role.name !== ROLE_NAMES.superAdmin) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
  }

  private async requireGym(gymId: string, tx: Prisma.TransactionClient | PrismaService = this.prisma): Promise<void> {
    if (!UUID.test(gymId)) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    const gym = await tx.gym.findUnique({ where: { id: gymId }, select: { id: true } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
  }

  private async requireInitialized(
    gymId: string,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    await this.requireGym(gymId, tx);
    const count = await tx.gymFeaturePermission.count({ where: { gymId } });
    if (count !== GYM_FEATURE_PERMISSIONS.length) {
      throw new ConflictException(NOT_INITIALIZED);
    }
  }
}

function auditDetail(detail: Prisma.JsonValue): {
  permission: string;
  oldValue: boolean;
  newValue: boolean;
} {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) {
    return { permission: '', oldValue: false, newValue: false };
  }
  const record = detail as Record<string, Prisma.JsonValue>;
  return {
    permission: typeof record.permission === 'string' ? record.permission : '',
    oldValue: record.oldValue === true,
    newValue: record.newValue === true,
  };
}
