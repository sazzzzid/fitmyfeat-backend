import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { lockRoleRow } from '../../infrastructure/persistence/prisma/row-locks.js';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { logSecurityEvent } from '../../infrastructure/telemetry/security-events.js';
import {
  LAST_SUPER_ADMIN,
  ROLE_RANK_REQUIRED,
  canAdministerRole,
  type RoleFacts,
} from './role-access.js';
import { ROLE_NAMES } from './role-names.js';

type Db = Prisma.TransactionClient | PrismaService;

export const ROLE_FACTS_SELECT = {
  name: true,
  rank: true,
  privileged: true,
} as const satisfies Prisma.RoleSelect;

export interface RoleAuthorityCheck {
  actorId: string;
  targetUserId: string;
  /** The roles the actor must outrank: the target's current role, plus the new role on assignment. */
  roles: readonly RoleFacts[];
  action: string;
}

export async function roleFactsOfUser(
  db: Db,
  userId: string,
): Promise<RoleFacts | null> {
  const row = await db.userAccount.findUnique({
    where: { id: userId },
    select: { role: { select: ROLE_FACTS_SELECT } },
  });
  return row?.role ?? null;
}

/**
 * Refuses with 403 unless the actor's saved role may administer every role
 * in `check.roles`. A refusal writes no audit row, only a security event.
 */
export async function assertRoleAuthority(
  db: Db,
  check: RoleAuthorityCheck,
): Promise<void> {
  const actor = await roleFactsOfUser(db, check.actorId);
  const refused = check.roles.find(
    (role) => !actor || !canAdministerRole(actor, role),
  );
  if (!refused) {
    return;
  }
  logSecurityEvent('role_rank_refused', {
    action: check.action,
    actorUserId: check.actorId,
    actorRole: actor?.name ?? null,
    targetUserId: check.targetUserId,
    targetRole: refused.name,
  });
  throw new ForbiddenException(ROLE_RANK_REQUIRED);
}

/**
 * Call inside a transaction before any write that can take an active
 * Super_Admin away (demote, deactivate, lock). Locks the Super_Admin role row
 * so two such changes cannot both see the other account as the one that stays.
 */
export async function assertSuperAdminRemains(
  tx: Prisma.TransactionClient,
  targetUserId: string,
): Promise<void> {
  const role = await tx.role.findUnique({
    where: { name: ROLE_NAMES.superAdmin },
    select: { id: true },
  });
  if (!role) {
    return;
  }
  await lockRoleRow(tx, role.id);
  const target = await tx.userAccount.findUnique({
    where: { id: targetUserId },
    select: { roleId: true, disabledAt: true, lockedAt: true },
  });
  if (
    !target ||
    target.roleId !== role.id ||
    target.disabledAt ||
    target.lockedAt
  ) {
    return;
  }
  const others = await tx.userAccount.count({
    where: {
      roleId: role.id,
      disabledAt: null,
      lockedAt: null,
      id: { not: targetUserId },
    },
  });
  if (others === 0) {
    throw new ConflictException(LAST_SUPER_ADMIN);
  }
}
