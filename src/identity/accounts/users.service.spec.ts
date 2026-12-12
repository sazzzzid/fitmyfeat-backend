import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { captureSecurityEvents } from '../../infrastructure/telemetry/security-events.js';
import { ROLE_RANK_REQUIRED } from '../../platform/access-control/public.js';
import { ROLE_ASSIGNMENT_CONFLICT, SELF_ROLE_CHANGE } from './users-rules.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  const roles = new Map([
    [
      'Super_Admin',
      { id: 'role-super', name: 'Super_Admin', rank: 100, privileged: true },
    ],
    [
      'Support_Admin',
      {
        id: 'role-support',
        name: 'Support_Admin',
        rank: 40,
        privileged: false,
      },
    ],
    [
      'Gym_Owner',
      { id: 'role-owner', name: 'Gym_Owner', rank: 10, privileged: false },
    ],
  ]);
  const roleById = (id: string) =>
    [...roles.values()].find((role) => role.id === id)!;
  const facts = (id: string) => {
    const { name, rank, privileged } = roleById(id);
    return { name, rank, privileged };
  };
  const users = [
    {
      id: 'user-1',
      email: 'admin@gym.test',
      emailKey: 'admin@gym.test',
      passwordHash: 'hash-admin',
      roleId: 'role-super',
    },
    {
      id: 'user-2',
      email: 'owner@gym.test',
      emailKey: 'owner@gym.test',
      passwordHash: 'hash-owner',
      roleId: 'role-owner',
    },
    {
      id: 'user-3',
      email: 'support@gym.test',
      emailKey: 'support@gym.test',
      passwordHash: 'hash-support',
      roleId: 'role-support',
    },
  ];
  let staleRole = false;
  const updateMany = vi.fn(
    async ({
      where,
      data,
    }: {
      where: { id: string; roleId: string };
      data: { roleId: string };
    }) => {
      const user = users.find(
        (item) => item.id === where.id && item.roleId === where.roleId,
      );
      if (!user || staleRole) {
        return { count: 0 };
      }
      user.roleId = data.roleId;
      return { count: 1 };
    },
  );
  const staffUserIds = new Set<string>();
  const prisma = {
    $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
      work(prisma),
    ),
    $queryRaw: vi.fn(async () => []),
    userAccount: {
      findMany: vi.fn(async (args: { select: Record<string, unknown> }) => {
        expect(args.select).not.toHaveProperty('passwordHash');
        expect(args.select).not.toHaveProperty('emailKey');
        return users.map((user) => ({
          id: user.id,
          email: user.email,
          role: { name: roleById(user.roleId).name },
        }));
      }),
      findUnique: vi.fn(
        async ({ where }: { where: { emailKey?: string; id?: string } }) => {
          const user = users.find((item) =>
            where.id !== undefined
              ? item.id === where.id
              : item.emailKey === where.emailKey,
          );
          return user ? { ...user, role: facts(user.roleId) } : null;
        },
      ),
      updateMany,
      create: vi.fn(),
    },
    role: {
      findUnique: vi.fn(
        async ({ where }: { where: { name: string } }) =>
          roles.get(where.name) ?? null,
      ),
      create: vi.fn(),
    },
    staffMember: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) =>
        staffUserIds.has(where.userId) ? { userId: where.userId } : null,
      ),
    },
    auditLog: { create: vi.fn(async () => ({})) },
  };
  const service = new UsersService(
    prisma as unknown as PrismaService,
    {} as never,
  );
  let restoreEvents: () => void;

  beforeAll(() => {
    restoreEvents = captureSecurityEvents(() => undefined);
  });
  afterAll(() => restoreEvents());
  beforeEach(() => {
    users[1]!.roleId = 'role-owner';
    staleRole = false;
    updateMany.mockClear();
    prisma.auditLog.create.mockClear();
  });

  it('lists every stored account and omits the hash', async () => {
    const listed = await service.list();
    expect(listed).toEqual({
      users: [
        { email: 'admin@gym.test', role: 'Super_Admin' },
        { email: 'owner@gym.test', role: 'Gym_Owner' },
        { email: 'support@gym.test', role: 'Support_Admin' },
      ],
    });
    expect(JSON.stringify(listed)).not.toContain('hash-admin');
  });

  it('replaces only roleId for a known email and exact role name', async () => {
    await expect(
      service.assignRole('user-1', ' Owner@gym.test ', 'Super_Admin'),
    ).resolves.toEqual({
      email: 'owner@gym.test',
      role: 'Super_Admin',
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'user-2', roleId: 'role-owner' },
      data: { roleId: 'role-super' },
    });
    expect(users[1]?.passwordHash).toBe('hash-owner');
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.userAccount.create).not.toHaveBeenCalled();
    expect(prisma.role.create).not.toHaveBeenCalled();
  });

  it('writes nothing for an unknown email or unknown role name', async () => {
    await expect(
      service.assignRole('user-1', 'missing@gym.test', 'Gym_Owner'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.assignRole('user-1', 'owner@gym.test', 'super_admin'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('rejects assigning Gym_Staff and rejects changing a staff account', async () => {
    await expect(
      service.assignRole('user-1', 'owner@gym.test', 'Gym_Staff'),
    ).rejects.toBeInstanceOf(BadRequestException);
    staffUserIds.add('user-2');
    await expect(
      service.assignRole('user-1', 'owner@gym.test', 'Super_Admin'),
    ).rejects.toThrow(new ConflictException('Staff role cannot be changed'));
    staffUserIds.delete('user-2');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuses a change to the caller’s own role', async () => {
    await expect(
      service.assignRole('user-1', 'admin@gym.test', 'Gym_Owner'),
    ).rejects.toThrow(new ForbiddenException(SELF_ROLE_CHANGE));
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuses a role the caller does not outrank and writes no audit row', async () => {
    await expect(
      service.assignRole('user-3', 'owner@gym.test', 'Super_Admin'),
    ).rejects.toThrow(new ForbiddenException(ROLE_RANK_REQUIRED));
    await expect(
      service.assignRole('user-3', 'admin@gym.test', 'Gym_Owner'),
    ).rejects.toThrow(new ForbiddenException(ROLE_RANK_REQUIRED));
    expect(updateMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('returns 409 when the role changed after the authority check', async () => {
    staleRole = true;
    await expect(
      service.assignRole('user-1', 'owner@gym.test', 'Support_Admin'),
    ).rejects.toThrow(new ConflictException(ROLE_ASSIGNMENT_CONFLICT));
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
