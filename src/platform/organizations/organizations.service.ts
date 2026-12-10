import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Gym, type GymStatus } from '@prisma/client';
import { GYM_STATUSES } from '../../gym/profile/public.js';
import type { PageQueryDto } from '../../shared/http/pagination/page-query.dto.js';
import {
  QUERY_INVALID,
  pageBody,
  searchNeedle,
} from '../../shared/http/pagination/list-query.js';
import { classifyEmail } from '../../shared/http/validation/email-address.js';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { ensureGymFeaturePermissions } from '../feature-management/gym-feature-entitlements/ensure-gym-feature-permissions.js';
import {
  GYM_CODE_UNAVAILABLE,
  allocateGymCode,
  isGymCodeCollision,
  isOwnerIdCollision,
} from '../../gym/profile/public.js';
import {
  OPTIONAL_PROFILE_FIELDS,
  parseOptionalProfileValue,
} from '../../gym/profile/public.js';
import { entitlementsFrom } from '../subscriptions/subscription-lifecycle/subscription-state.js';
import type {
  CreateOrganizationDto,
  ListOrganizationsQueryDto,
  UpdateOrganizationDto,
} from './dto/organization.dto.js';
import {
  GYM_ALREADY_EXISTS,
  INFORMATION_INCOMPLETE,
  ORGANIZATION_ARCHIVED,
  ORGANIZATION_NOT_FOUND,
  ORGANIZATION_NOT_VERIFIED,
  ORGANIZATION_VALUES_INVALID,
  OWNER_ACCOUNT_REQUIRED,
  OWNER_ALREADY_ASSIGNED,
  OWNER_NOT_FOUND,
  STATUS_CHANGE_NOT_ALLOWED,
  informationIsComplete,
  statusAfter,
  type OrganizationChange,
} from './organization-rules.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEXT_FIELDS = ['gymName', 'address', 'contact', 'timing'] as const;

const profileInclude = {
  owner: {
    select: {
      email: true,
      ownerProfile: { select: { displayName: true } },
    },
  },
} as const;

type GymProfile = Gym & {
  owner: {
    email: string;
    ownerProfile: { displayName: string } | null;
  };
};

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListOrganizationsQueryDto) {
    const where = listWhere(query);
    const gyms = await this.prisma.gym.findMany({
      where,
      include: { owner: { select: { email: true } } },
      orderBy: [{ gymName: 'asc' }, { id: 'asc' }],
    });
    const rows = gyms.map((gym) => ({
      id: gym.id,
      status: gym.status,
      gymName: gym.gymName,
      gymCode: gym.gymCode,
      ownerEmail: gym.owner.email,
      verifiedAt: iso(gym.verifiedAt),
      submittedAt: iso(gym.submittedAt),
      activatedAt: iso(gym.activatedAt),
      archivedAt: iso(gym.archivedAt),
    }));
    return pageBody('organizations', rows, query.limit, query.cursor, (row) => row.id);
  }

  async create(actorId: string, body: CreateOrganizationDto) {
    const owner = await this.requireOwner(body.ownerEmail);
    if (owner.gym) {
      throw new ConflictException(GYM_ALREADY_EXISTS);
    }
    const data = {
      ownerId: owner.id,
      status: 'setup_in_progress' as const,
      gymName: requiredText(body.gymName),
      address: requiredText(body.address),
      contact: requiredText(body.contact),
      timing: requiredText(body.timing),
      ...optionalFields(body),
    };
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const gym = await tx.gym.create({
            data: { ...data, gymCode: await allocateGymCode(tx) },
            include: profileInclude,
          });
          await ensureGymFeaturePermissions(tx, gym.id);
          await writeAudit(tx, actorId, gym.id, 'organization_created', {
            status: gym.status,
            ownerEmail: gym.owner.email,
          });
          return toProfile(gym);
        });
      } catch (error) {
        if (isOwnerIdCollision(error)) {
          throw new ConflictException(GYM_ALREADY_EXISTS);
        }
        if (isGymCodeCollision(error)) {
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException(GYM_CODE_UNAVAILABLE);
  }

  async get(id: string) {
    return toProfile(await this.requireGym(id));
  }

  async update(actorId: string, id: string, body: UpdateOrganizationDto) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    const data = changedFields(body);
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.gym.updateMany({
        where: { id, status: { not: 'archived' } },
        data,
      });
      if (result.count !== 1) {
        throw new ConflictException(ORGANIZATION_ARCHIVED);
      }
      await writeAudit(tx, actorId, id, 'organization_updated', {
        fields: Object.keys(data),
      });
      return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
    });
    return toProfile(updated);
  }

  async assignOwner(actorId: string, id: string, ownerEmail: string) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    const owner = await this.requireOwner(ownerEmail);
    if (owner.gym?.id === id) {
      throw new ConflictException(OWNER_ALREADY_ASSIGNED);
    }
    if (owner.gym) {
      throw new ConflictException(GYM_ALREADY_EXISTS);
    }
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const result = await tx.gym.updateMany({
          where: { id, status: { not: 'archived' } },
          data: { ownerId: owner.id },
        });
        if (result.count !== 1) {
          throw new ConflictException(ORGANIZATION_ARCHIVED);
        }
        await writeAudit(tx, actorId, id, 'organization_owner_assigned', {
          ownerEmail: owner.email,
        });
        return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
      });
      return toProfile(updated);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(GYM_ALREADY_EXISTS);
      }
      throw error;
    }
  }

  async changeStatus(actorId: string, id: string, change: OrganizationChange) {
    const gym = await this.requireGym(id);
    const next = statusAfter(gym.status, change);
    if (!next) {
      throw new ConflictException(STATUS_CHANGE_NOT_ALLOWED);
    }
    const data: Prisma.GymUpdateManyMutationInput = { status: next };
    if (change === 'activate') {
      data.activatedAt = new Date();
    }
    if (change === 'archive') {
      data.archivedAt = new Date();
    }
    if (change === 'restore') {
      data.archivedAt = null;
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.gym.updateMany({
        where: { id, status: gym.status },
        data,
      });
      if (result.count !== 1) {
        throw new ConflictException(STATUS_CHANGE_NOT_ALLOWED);
      }
      await writeAudit(tx, actorId, id, actionName(change), {
        from: gym.status,
        to: next,
      });
      return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
    });
    return toProfile(updated);
  }

  async verify(actorId: string, id: string) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    if (!informationIsComplete(gym)) {
      throw new ConflictException(INFORMATION_INCOMPLETE);
    }
    if (gym.verifiedAt) {
      return toProfile(gym);
    }
    const verifiedAt = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.gym.updateMany({
        where: { id, verifiedAt: null, status: { not: 'archived' } },
        data: { verifiedAt },
      });
      if (result.count !== 1) {
        return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
      }
      await writeAudit(tx, actorId, id, 'organization_verified', {});
      return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
    });
    return toProfile(updated);
  }

  async unverify(actorId: string, id: string) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    if (!gym.verifiedAt) {
      throw new ConflictException(ORGANIZATION_NOT_VERIFIED);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.gym.updateMany({
        where: { id, verifiedAt: { not: null }, status: { not: 'archived' } },
        data: { verifiedAt: null },
      });
      if (result.count !== 1) {
        throw new ConflictException(ORGANIZATION_NOT_VERIFIED);
      }
      await writeAudit(tx, actorId, id, 'organization_unverified', {});
      return tx.gym.findUniqueOrThrow({ where: { id }, include: profileInclude });
    });
    return toProfile(updated);
  }

  async history(id: string, query: PageQueryDto) {
    await this.requireGym(id);
    const rows = await this.prisma.auditLog.findMany({
      where: { gymId: id },
      include: { actor: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const entries = rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorEmail: row.actor.email,
      targetType: row.targetType,
      targetId: row.targetId,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    }));
    return pageBody('entries', entries, query.limit, query.cursor, (row) => row.id);
  }

  async branches(id: string) {
    await this.requireGym(id);
    const rows = await this.prisma.subscription.findMany({
      where: { gymId: id },
      include: { plan: { select: { code: true } } },
    });
    const branches = await this.prisma.gymBranch.findMany({
      where: { gymId: id },
      orderBy: { name: 'asc' },
    });
    return {
      branches: branches.map((branch) => ({
        id: branch.id,
        name: branch.name,
        address: branch.address,
        phone: branch.phone,
        isPrimary: branch.isPrimary,
      })),
      maxBranches: entitlementsFrom(rows, new Date()).maxBranches,
    };
  }

  private async requireGym(id: string): Promise<GymProfile> {
    if (!UUID.test(id)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const gym = await this.prisma.gym.findUnique({
      where: { id },
      include: profileInclude,
    });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    return gym;
  }

  private async requireOwner(ownerEmail: string) {
    const email = classifyEmail(ownerEmail);
    if (email.status !== 'valid') {
      throw new BadRequestException(ORGANIZATION_VALUES_INVALID);
    }
    const owner = await this.prisma.userAccount.findUnique({
      where: { emailKey: email.emailKey },
      include: { role: true, gym: { select: { id: true } } },
    });
    if (!owner) {
      throw new NotFoundException(OWNER_NOT_FOUND);
    }
    if (owner.role.name !== 'Gym_Owner') {
      throw new ConflictException(OWNER_ACCOUNT_REQUIRED);
    }
    return owner;
  }
}

function listWhere(query: ListOrganizationsQueryDto): Prisma.GymWhereInput {
  const status = parseStatus(query.status);
  const verified = parseVerified(query.verified);
  const needle = searchNeedle(query.q);
  return {
    ...(status ? { status } : { status: { not: 'archived' } }),
    ...(verified === undefined
      ? {}
      : { verifiedAt: verified ? { not: null } : null }),
    ...(needle
      ? {
          OR: [
            { gymName: { contains: needle, mode: 'insensitive' } },
            { owner: { email: { contains: needle, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
}

function parseStatus(status: string | undefined): GymStatus | undefined {
  if (status === undefined) {
    return undefined;
  }
  if (!(GYM_STATUSES as readonly string[]).includes(status)) {
    throw new BadRequestException(QUERY_INVALID);
  }
  return status as GymStatus;
}

function parseVerified(verified: string | undefined): boolean | undefined {
  if (verified === undefined) {
    return undefined;
  }
  if (verified === 'true') {
    return true;
  }
  if (verified === 'false') {
    return false;
  }
  throw new BadRequestException(QUERY_INVALID);
}

function requiredText(value: string): string {
  if (value.length < 1) {
    throw new BadRequestException(ORGANIZATION_VALUES_INVALID);
  }
  return value;
}

function actionName(change: OrganizationChange): string {
  const names: Record<OrganizationChange, string> = {
    activate: 'organization_activated',
    deactivate: 'organization_deactivated',
    suspend: 'organization_suspended',
    restore: 'organization_restored',
    archive: 'organization_archived',
  };
  return names[change];
}

function optionalFields(
  body: CreateOrganizationDto | UpdateOrganizationDto,
): Record<string, string | null> {
  const data: Record<string, string | null> = {};
  for (const field of OPTIONAL_PROFILE_FIELDS) {
    if (body[field] === undefined) {
      continue;
    }
    data[field] = parseOptionalProfileValue(field, body[field]);
  }
  return data;
}

function changedFields(body: UpdateOrganizationDto): Record<string, string | null> {
  const data: Record<string, string | null> = {};
  let present = false;
  for (const field of TEXT_FIELDS) {
    if (body[field] === undefined) {
      continue;
    }
    present = true;
    data[field] = requiredText(body[field]);
  }
  const optional = optionalFields(body);
  if (Object.keys(optional).length > 0) {
    present = true;
  }
  if (!present) {
    throw new BadRequestException(ORGANIZATION_VALUES_INVALID);
  }
  return { ...data, ...optional };
}

function toProfile(gym: GymProfile) {
  return {
    id: gym.id,
    status: gym.status,
    gymName: gym.gymName,
    address: gym.address,
    contact: gym.contact,
    timing: gym.timing,
    logoValue: gym.logoValue,
    contactEmail: gym.contactEmail,
    description: gym.description,
    mapsUrl: gym.mapsUrl,
    gymCode: gym.gymCode,
    ownerEmail: gym.owner.email,
    ownerDisplayName: gym.owner.ownerProfile?.displayName ?? null,
    verifiedAt: iso(gym.verifiedAt),
    submittedAt: iso(gym.submittedAt),
    activatedAt: iso(gym.activatedAt),
    archivedAt: iso(gym.archivedAt),
  };
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  gymId: string,
  action: string,
  detail: Prisma.InputJsonValue,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      gymId,
      actorUserId: actorId,
      action,
      targetType: 'organization',
      targetId: gymId,
      detail,
    },
  });
}
