import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  captureSecurityEvents,
  type SecurityEvent,
} from '../../infrastructure/telemetry/security-events.js';
import {
  LAST_SUPER_ADMIN,
  ROLE_RANK_REQUIRED,
  type RoleFacts,
} from './role-access.js';
import {
  assertRoleAuthority,
  assertSuperAdminRemains,
} from './role-authority.js';

interface Account {
  id: string;
  roleId: string;
  disabledAt: Date | null;
  lockedAt: Date | null;
}

const ROLES: Record<string, RoleFacts & { id: string }> = {
  'role-super': {
    id: 'role-super',
    name: 'Super_Admin',
    rank: 100,
    privileged: true,
  },
  'role-support': {
    id: 'role-support',
    name: 'Support_Admin',
    rank: 40,
    privileged: false,
  },
  'role-owner': {
    id: 'role-owner',
    name: 'Gym_Owner',
    rank: 10,
    privileged: false,
  },
};

function fakeDb(accounts: Account[]) {
  const queryRaw = vi.fn(async () => []);
  const db = {
    $queryRaw: queryRaw,
    role: {
      findUnique: vi.fn(async ({ where }: { where: { name: string } }) => {
        const role = Object.values(ROLES).find(
          (item) => item.name === where.name,
        );
        return role ? { id: role.id } : null;
      }),
    },
    userAccount: {
      findUnique: vi.fn(
        async ({
          where,
          select,
        }: {
          where: { id: string };
          select: Record<string, unknown>;
        }) => {
          const account = accounts.find((item) => item.id === where.id);
          if (!account) {
            return null;
          }
          if ('role' in select) {
            const { id: _id, ...facts } = ROLES[account.roleId]!;
            return { role: facts };
          }
          return account;
        },
      ),
      count: vi.fn(
        async ({ where }: { where: { roleId: string; id: { not: string } } }) =>
          accounts.filter(
            (item) =>
              item.roleId === where.roleId &&
              item.id !== where.id.not &&
              item.disabledAt === null &&
              item.lockedAt === null,
          ).length,
      ),
    },
  };
  return { db: db as unknown as Prisma.TransactionClient, queryRaw };
}

const active = (id: string, roleId: string): Account => ({
  id,
  roleId,
  disabledAt: null,
  lockedAt: null,
});

describe('assertRoleAuthority', () => {
  let restore: (() => void) | undefined;
  afterEach(() => restore?.());

  it('refuses with 403 and records a security event when the actor does not outrank the target', async () => {
    const events: SecurityEvent[] = [];
    restore = captureSecurityEvents((entry) => events.push(entry));
    const { db } = fakeDb([
      active('support', 'role-support'),
      active('super', 'role-super'),
    ]);
    await expect(
      assertRoleAuthority(db, {
        actorId: 'support',
        targetUserId: 'super',
        roles: [ROLES['role-super']!],
        action: 'lock',
      }),
    ).rejects.toThrow(new ForbiddenException(ROLE_RANK_REQUIRED));
    expect(events).toEqual([
      {
        event: 'role_rank_refused',
        action: 'lock',
        actorUserId: 'support',
        actorRole: 'Support_Admin',
        targetUserId: 'super',
        targetRole: 'Super_Admin',
      },
    ]);
  });

  it('checks every listed role, so assignment needs authority over both the old and the new role', async () => {
    restore = captureSecurityEvents(() => undefined);
    const { db } = fakeDb([
      active('support', 'role-support'),
      active('owner', 'role-owner'),
    ]);
    await expect(
      assertRoleAuthority(db, {
        actorId: 'support',
        targetUserId: 'owner',
        roles: [ROLES['role-owner']!, ROLES['role-super']!],
        action: 'assign_role',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      assertRoleAuthority(db, {
        actorId: 'support',
        targetUserId: 'owner',
        roles: [ROLES['role-owner']!],
        action: 'lock',
      }),
    ).resolves.toBeUndefined();
  });

  it('refuses an actor whose account no longer exists', async () => {
    restore = captureSecurityEvents(() => undefined);
    const { db } = fakeDb([]);
    await expect(
      assertRoleAuthority(db, {
        actorId: 'gone',
        targetUserId: 'owner',
        roles: [ROLES['role-owner']!],
        action: 'lock',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('assertSuperAdminRemains', () => {
  it('locks the Super_Admin role row before counting', async () => {
    const { db, queryRaw } = fakeDb([
      active('a', 'role-super'),
      active('b', 'role-super'),
    ]);
    await assertSuperAdminRemains(db, 'b');
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('refuses with 409 when the target is the last active, unlocked Super_Admin', async () => {
    const { db } = fakeDb([
      active('a', 'role-super'),
      { ...active('b', 'role-super'), lockedAt: new Date() },
      { ...active('c', 'role-super'), disabledAt: new Date() },
    ]);
    await expect(assertSuperAdminRemains(db, 'a')).rejects.toThrow(
      new ConflictException(LAST_SUPER_ADMIN),
    );
  });

  it('allows the change when another active Super_Admin remains, or the target is not an active Super_Admin', async () => {
    const { db } = fakeDb([
      active('a', 'role-super'),
      active('b', 'role-super'),
      { ...active('c', 'role-super'), lockedAt: new Date() },
      active('owner', 'role-owner'),
    ]);
    await expect(assertSuperAdminRemains(db, 'a')).resolves.toBeUndefined();
    await expect(assertSuperAdminRemains(db, 'c')).resolves.toBeUndefined();
    await expect(assertSuperAdminRemains(db, 'owner')).resolves.toBeUndefined();
  });
});
