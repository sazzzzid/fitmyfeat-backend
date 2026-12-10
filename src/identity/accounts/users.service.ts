import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ROLE_NAMES } from '../../platform/access-control/public.js';
import { classifyEmail } from '../../shared/http/validation/email-address.js';
import { pageBody, searchNeedle } from '../../shared/http/pagination/list-query.js';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { AuthService } from '../authentication/auth.service.js';

const INVALID_ASSIGNMENT = 'Role assignment is not valid';
const USER_NOT_FOUND = 'User was not found';
const SELF_ACCESS = 'You cannot change your own access';
const ALREADY_ACTIVE = 'User account is already active';
const ALREADY_DISABLED = 'User account is already disabled';
const ALREADY_LOCKED = 'User account is already locked';
const NOT_LOCKED = 'User account is not locked';
const DETAILS_NOT_ALLOWED = 'User details cannot be changed';
const CONTACT_INCOMPLETE = 'User contact is incomplete';
const NOT_VERIFIED = 'User is not verified';
const SESSION_NOT_FOUND = 'Session was not found';
const PROFILE_INVALID =
  'Display name or contact value is empty or exceeds the maximum length';
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async list(query: { q?: string; limit?: number; cursor?: string } = {}): Promise<{
    users: Array<{ email: string; role: string }>;
    nextCursor?: string | null;
  }> {
    const needle = searchNeedle(query.q);
    const users = await this.prisma.userAccount.findMany({
      select: { id: true, email: true, role: { select: { name: true } } },
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
    });
    const listed = users
      .filter((user) => !needle || user.email.toLowerCase().includes(needle))
      .map((user) => ({ id: user.id, email: user.email, role: user.role.name }))
      .sort(
        (a, b) =>
          a.email.localeCompare(b.email) || (a.id ?? '').localeCompare(b.id ?? ''),
      );
    const page = pageBody('users', listed, query.limit, query.cursor, (row) => row.id);
    return {
      users: page.users.map(({ email, role }) => ({ email, role })),
      ...(query.limit !== undefined ? { nextCursor: page.nextCursor ?? null } : {}),
    };
  }

  async assignRole(
    actorId: string,
    emailInput: unknown,
    roleName: unknown,
  ): Promise<{ email: string; role: string }> {
    const email = classifyEmail(emailInput);
    if (email.status !== 'valid' || typeof roleName !== 'string') {
      throw new BadRequestException(INVALID_ASSIGNMENT);
    }
    if (roleName === ROLE_NAMES.gymStaff) {
      throw new BadRequestException(INVALID_ASSIGNMENT);
    }
    const user = await this.prisma.userAccount.findUnique({
      where: { emailKey: email.emailKey },
    });
    const role = await this.prisma.role.findUnique({
      where: { name: roleName },
    });
    if (!user || !role) {
      throw new BadRequestException(INVALID_ASSIGNMENT);
    }
    const staff = await this.prisma.staffMember.findUnique({
      where: { userId: user.id },
    });
    if (staff) {
      throw new ConflictException('Staff role cannot be changed');
    }
    await this.prisma.userAccount.update({
      where: { id: user.id },
      data: { roleId: role.id },
    });
    await this.audit(actorId, user.id, 'user_role_assigned', {
      role: role.name,
    });
    return { email: user.email, role: role.name };
  }

  async createOwner(actorId: string, email: unknown, password: unknown) {
    const created = await this.auth.register(email, password);
    const classified = classifyEmail(email);
    if (classified.status !== 'valid') {
      throw new BadRequestException('Email_Address is not valid');
    }
    const user = await this.prisma.userAccount.findUniqueOrThrow({
      where: { emailKey: classified.emailKey },
    });
    await this.audit(actorId, user.id, 'user_created', {});
    return { id: user.id, email: created.email, role: created.role };
  }

  async listOwners(query: { q?: string; limit?: number; cursor?: string }) {
    const needle = searchNeedle(query.q);
    const owners = await this.prisma.userAccount.findMany({
      where: { role: { name: ROLE_NAMES.gymOwner } },
      include: {
        gym: { select: { id: true, gymName: true, status: true } },
      },
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
    });
    const rows = owners
      .filter((owner) => !needle || owner.email.toLowerCase().includes(needle))
      .map((owner) => ({
        id: owner.id,
        email: owner.email,
        role: ROLE_NAMES.gymOwner,
        disabledAt: iso(owner.disabledAt),
        lockedAt: iso(owner.lockedAt),
        verifiedAt: iso(owner.verifiedAt),
        organization: owner.gym
          ? {
              id: owner.gym.id,
              gymName: owner.gym.gymName,
              status: owner.gym.status,
            }
          : null,
      }));
    return pageBody('owners', rows, query.limit, query.cursor, (row) => row.id);
  }

  async get(id: string) {
    return toUser(await this.requireUser(id));
  }

  async update(actorId: string, id: string, displayName: unknown, contact: unknown) {
    const user = await this.requireUser(id);
    if (user.role.name !== ROLE_NAMES.gymOwner || user.staffMember) {
      throw new ConflictException(DETAILS_NOT_ALLOWED);
    }
    if (!isProfileValue(displayName, 100) || !isProfileValue(contact, 254)) {
      throw new BadRequestException(PROFILE_INVALID);
    }
    await this.prisma.ownerProfile.upsert({
      where: { userId: id },
      create: { userId: id, displayName, contact },
      update: { displayName, contact },
    });
    await this.audit(actorId, id, 'user_updated', { fields: ['displayName', 'contact'] });
    return toUser(await this.requireUser(id));
  }

  async activate(actorId: string, id: string) {
    return this.setAccess(actorId, id, 'activate');
  }

  async deactivate(actorId: string, id: string) {
    return this.setAccess(actorId, id, 'deactivate');
  }

  async lock(actorId: string, id: string) {
    return this.setAccess(actorId, id, 'lock');
  }

  async unlock(actorId: string, id: string) {
    return this.setAccess(actorId, id, 'unlock');
  }

  async resetAccess(actorId: string, id: string) {
    const user = await this.requireUser(id);
    const result = await this.auth.forgotPassword(user.email);
    await this.audit(actorId, id, 'user_reset_requested', {});
    return result;
  }

  async verify(actorId: string, id: string) {
    const user = await this.requireUser(id);
    if (
      user.role.name !== ROLE_NAMES.gymOwner ||
      !user.ownerProfile ||
      user.ownerProfile.displayName.length < 1 ||
      user.ownerProfile.contact.length < 1
    ) {
      throw new ConflictException(CONTACT_INCOMPLETE);
    }
    if (user.verifiedAt) {
      return toUser(user);
    }
    await this.prisma.userAccount.update({
      where: { id },
      data: { verifiedAt: new Date() },
    });
    await this.audit(actorId, id, 'user_verified', {});
    return toUser(await this.requireUser(id));
  }

  async unverify(actorId: string, id: string) {
    const user = await this.requireUser(id);
    if (!user.verifiedAt) {
      throw new ConflictException(NOT_VERIFIED);
    }
    await this.prisma.userAccount.update({
      where: { id },
      data: { verifiedAt: null },
    });
    await this.audit(actorId, id, 'user_unverified', {});
    return toUser(await this.requireUser(id));
  }

  async logins(id: string, query: { limit?: number; cursor?: string }) {
    await this.requireUser(id);
    const rows = await this.prisma.userLogin.findMany({
      where: { userId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const entries = rows.map((row) => ({
      id: row.id,
      result: row.result,
      createdAt: row.createdAt.toISOString(),
    }));
    return pageBody('logins', entries, query.limit, query.cursor, (row) => row.id);
  }

  async history(id: string, query: { limit?: number; cursor?: string }) {
    await this.requireUser(id);
    const rows = await this.prisma.auditLog.findMany({
      where: { targetType: 'user', targetId: id },
      include: { actor: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const entries = rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorEmail: row.actor.email,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    }));
    return pageBody('entries', entries, query.limit, query.cursor, (row) => row.id);
  }

  async sessions(id: string) {
    await this.requireUser(id);
    const rows = await this.prisma.userSession.findMany({
      where: { userId: id, revokedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async revokeSession(id: string, sessionId: string) {
    await this.requireUser(id);
    if (!UUID.test(sessionId)) {
      throw new NotFoundException(SESSION_NOT_FOUND);
    }
    const updated = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (updated.count !== 1) {
      throw new NotFoundException(SESSION_NOT_FOUND);
    }
    return { revoked: true };
  }

  async revokeAllSessions(id: string) {
    await this.requireUser(id);
    const updated = await this.prisma.userSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: updated.count };
  }

  async assignOrganization(actorId: string, id: string, organizationId: unknown) {
    if (typeof organizationId !== 'string' || !UUID.test(organizationId)) {
      throw new NotFoundException('Organization was not found');
    }
    const user = await this.requireUser(id);
    if (user.role.name !== ROLE_NAMES.gymOwner || user.staffMember) {
      throw new ConflictException('Owner account is required');
    }
    const gym = await this.prisma.gym.findUnique({ where: { id: organizationId } });
    if (!gym) {
      throw new NotFoundException('Organization was not found');
    }
    if (gym.status === 'archived') {
      throw new ConflictException('Organization is archived');
    }
    if (user.gym?.id === gym.id) {
      throw new ConflictException('Owner is already assigned');
    }
    if (user.gym) {
      throw new ConflictException('Gym already exists');
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.gym.update({
          where: { id: gym.id },
          data: { ownerId: user.id },
        });
        await tx.auditLog.create({
          data: {
            gymId: gym.id,
            actorUserId: actorId,
            action: 'organization_owner_assigned',
            targetType: 'organization',
            targetId: gym.id,
            detail: { ownerEmail: user.email },
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: actorId,
            action: 'user_organization_assigned',
            targetType: 'user',
            targetId: user.id,
            detail: { organizationId: gym.id },
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Gym already exists');
      }
      throw error;
    }
    return toUser(await this.requireUser(id));
  }

  private async setAccess(
    actorId: string,
    id: string,
    change: 'activate' | 'deactivate' | 'lock' | 'unlock',
  ) {
    if (actorId === id && (change === 'deactivate' || change === 'lock')) {
      throw new ConflictException(SELF_ACCESS);
    }
    const user = await this.requireUser(id);
    if (change === 'activate' && !user.disabledAt) {
      throw new ConflictException(ALREADY_ACTIVE);
    }
    if (change === 'deactivate' && user.disabledAt) {
      throw new ConflictException(ALREADY_DISABLED);
    }
    if (change === 'lock' && user.lockedAt) {
      throw new ConflictException(ALREADY_LOCKED);
    }
    if (change === 'unlock' && !user.lockedAt) {
      throw new ConflictException(NOT_LOCKED);
    }
    const now = new Date();
    await this.prisma.userAccount.update({
      where: { id },
      data:
        change === 'activate'
          ? { disabledAt: null }
          : change === 'deactivate'
            ? { disabledAt: now }
            : change === 'lock'
              ? { lockedAt: now }
              : { lockedAt: null },
    });
    if (change === 'deactivate' || change === 'lock') {
      await this.prisma.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now },
      });
    }
    const action = {
      activate: 'user_activated',
      deactivate: 'user_deactivated',
      lock: 'user_locked',
      unlock: 'user_unlocked',
    }[change];
    await this.audit(actorId, id, action, {});
    return toUser(await this.requireUser(id));
  }

  private async requireUser(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(USER_NOT_FOUND);
    }
    const user = await this.prisma.userAccount.findUnique({
      where: { id },
      include: {
        role: true,
        ownerProfile: true,
        gym: { select: { id: true, gymName: true, status: true } },
        staffMember: { select: { gymId: true, gym: { select: { id: true, gymName: true, status: true } } } },
      },
    });
    if (!user) {
      throw new NotFoundException(USER_NOT_FOUND);
    }
    return user;
  }

  private async audit(
    actorId: string,
    userId: string,
    action: string,
    detail: Record<string, string | string[]>,
  ) {
    await this.prisma.auditLog.create({
      data: {
        actorUserId: actorId,
        action,
        targetType: 'user',
        targetId: userId,
        detail,
      },
    });
  }
}

type ManagedUser = {
  id: string;
  email: string;
  disabledAt: Date | null;
  lockedAt: Date | null;
  verifiedAt: Date | null;
  role: { name: string };
  ownerProfile: { displayName: string; contact: string } | null;
  gym: { id: string; gymName: string | null; status: string } | null;
  staffMember: {
    gym: { id: string; gymName: string | null; status: string };
  } | null;
};

function toUser(user: ManagedUser) {
  const organization = user.gym ?? user.staffMember?.gym ?? null;
  return {
    id: user.id,
    email: user.email,
    role: user.role.name,
    displayName: user.ownerProfile?.displayName ?? null,
    contact: user.ownerProfile?.contact ?? null,
    disabledAt: iso(user.disabledAt),
    lockedAt: iso(user.lockedAt),
    verifiedAt: iso(user.verifiedAt),
    organization: organization
      ? {
          id: organization.id,
          gymName: organization.gymName,
          status: organization.status,
        }
      : null,
  };
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function isProfileValue(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= maxLength &&
    /[^ \t\r\n]/.test(value)
  );
}
