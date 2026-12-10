import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import {
  DashboardService,
  NEW_REGISTRATION_WINDOW_MS,
} from './dashboard.service.js';

vi.mock('../../../gym/profile/gym-logo.js', () => ({
  readLogoStorage: vi.fn(async () => ({ bytes: 40, fileCount: 2 })),
}));

describe('DashboardService', () => {
  it('maps a missing status count to 0 and returns only the four count names', async () => {
    const prisma = {
      $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          userAccount: { count: async () => 2 },
          gym: {
            groupBy: async () => [
              { status: 'active', _count: { _all: 3 } },
            ],
          },
        }),
      ),
    };
    const service = new DashboardService(prisma as unknown as PrismaService);
    const stats = await service.getStats();
    expect(stats).toEqual({
      userCount: 2,
      setupInProgressCount: 0,
      pendingCount: 0,
      activeCount: 3,
    });
    expect(Object.keys(stats)).toEqual([
      'userCount',
      'setupInProgressCount',
      'pendingCount',
      'activeCount',
    ]);
    expect(Object.keys(stats)).not.toContain('revenue');
    expect(Object.keys(stats)).not.toContain('attendance');
  });

  it('maps operations counts and leaves money out of the body', async () => {
    const now = new Date('2026-11-29T00:00:00.000Z');
    const gymCount = vi.fn(
      async (_query: { where: { submittedAt: { gte: Date } } }) => 4,
    );
    const prisma = {
      $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          $queryRaw: async () => [{ ok: 1 }],
          gym: {
            groupBy: async () => [
              { status: 'active', _count: { _all: 2 } },
              { status: 'pending', _count: { _all: 1 } },
              { status: 'setup_in_progress', _count: { _all: 3 } },
              { status: 'inactive', _count: { _all: 2 } },
              { status: 'suspended', _count: { _all: 1 } },
              { status: 'archived', _count: { _all: 1 } },
            ],
            count: gymCount,
          },
          member: {
            count: vi.fn(async () => 8),
            groupBy: async () => [{ gymId: 'gym-1' }],
          },
          userAccount: { count: vi.fn(async () => 5) },
          staffMember: {
            count: vi.fn(async () => 6),
            groupBy: async () => [],
          },
          subscription: {
            findMany: async () => [
              row('gym-1', 'basic', '2026-12-29T00:00:00.000Z'),
              row('gym-1', 'pro', '2026-10-01T00:00:00.000Z'),
              row('gym-2', 'custom', '2026-12-01T00:00:00.000Z'),
            ],
            groupBy: async () => [{ gymId: 'gym-1' }, { gymId: 'gym-2' }],
          },
          plan: {
            findMany: async () => [{ code: 'enterprise' }, { code: 'basic' }],
          },
          membership: { groupBy: async () => [{ gymId: 'gym-1' }] },
          expense: { groupBy: async () => [] },
          message: { groupBy: async () => [{ gymId: 'gym-1' }, { gymId: 'gym-9' }] },
          auditLog: {
            findMany: async () => [
              {
                id: 'audit-1',
                action: 'staff.created',
                targetType: 'staff',
                targetId: 'staff-1',
                gymId: 'gym-1',
                createdAt: now,
              },
            ],
          },
        }),
      ),
    };
    const service = new DashboardService(prisma as unknown as PrismaService);
    const body = await service.getOperations(now);
    expect(body.totalGyms).toBe(10);
    expect(body.activeGyms).toBe(2);
    expect(body.inactiveGyms).toBe(2);
    expect(body.suspendedGyms).toBe(1);
    expect(body.archivedGyms).toBe(1);
    expect(body.newRegistrations).toBe(4);
    expect(body.totalMembers).toBe(8);
    expect(body.totalGymOwners).toBe(5);
    expect(body.totalStaffUsers).toBe(6);
    expect(body.subscriptionDistribution).toEqual({
      none: 8,
      plans: [
        { code: 'basic', gymCount: 1 },
        { code: 'custom', gymCount: 1 },
        { code: 'enterprise', gymCount: 0 },
      ],
    });
    expect(body.featureUsage).toEqual({
      members: 1,
      staff: 0,
      memberships: 1,
      expenses: 0,
      messages: 2,
      subscriptions: 2,
    });
    expect(body.storageUsage).toEqual({ bytes: 40, fileCount: 2 });
    expect(body.systemHealth).toEqual({ api: 'up', database: 'up' });
    expect(body.recentActivities).toEqual([
      {
        id: 'audit-1',
        action: 'staff.created',
        targetType: 'staff',
        targetId: 'staff-1',
        gymId: 'gym-1',
        createdAt: now.toISOString(),
      },
    ]);
    const since = gymCount.mock.calls[0]?.[0];
    expect(since).toBeDefined();
    expect(now.getTime() - since!.where.submittedAt.gte.getTime()).toBe(
      NEW_REGISTRATION_WINDOW_MS,
    );
    const encoded = JSON.stringify(body);
    expect(encoded).not.toContain('revenue');
    expect(encoded).not.toContain('Paise');
    expect(encoded).not.toContain('attendance');
    expect(encoded).not.toContain('commission');
  });
});

function row(gymId: string, code: string, periodEnd: string) {
  return {
    id: `${gymId}-${code}`,
    gymId,
    status: 'active' as const,
    currentPeriodEnd: new Date(periodEnd),
    createdAt: new Date(periodEnd),
    plan: { code },
  };
}
