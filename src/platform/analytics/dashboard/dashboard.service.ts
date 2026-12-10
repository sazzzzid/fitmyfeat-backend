import { Injectable } from '@nestjs/common';
import { Prisma, type Subscription } from '@prisma/client';
import {
  readApiUsage,
  readRecentErrors,
  type ApiUsage,
  type ApplicationError,
} from '../../../infrastructure/telemetry/platform-telemetry.js';
import { parseRequiredDayRange } from '../../../shared/http/pagination/list-query.js';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { readLogoStorage } from '../../../gym/profile/public.js';
import { isInEffect, pickCurrent } from '../../subscriptions/subscription-lifecycle/subscription-state.js';

export const NEW_REGISTRATION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type DistributionRow = Pick<
  Subscription,
  'id' | 'gymId' | 'status' | 'currentPeriodEnd' | 'createdAt'
> & { plan: { code: string } };

export interface OperationsDashboard {
  totalGyms: number;
  activeGyms: number;
  inactiveGyms: number;
  suspendedGyms: number;
  archivedGyms: number;
  newRegistrations: number;
  totalMembers: number;
  totalGymOwners: number;
  totalStaffUsers: number;
  subscriptionDistribution: {
    none: number;
    plans: Array<{ code: string; gymCount: number }>;
  };
  featureUsage: {
    members: number;
    staff: number;
    memberships: number;
    expenses: number;
    messages: number;
    subscriptions: number;
  };
  storageUsage: { bytes: number; fileCount: number };
  apiUsage: ApiUsage;
  systemHealth: { api: 'up'; database: 'up' };
  errorMonitoring: { recent: ApplicationError[] };
  recentActivities: Array<{
    id: string;
    action: string;
    targetType: string;
    targetId: string;
    gymId: string | null;
    createdAt: string;
  }>;
}

export interface PlatformStats {
  userCount: number;
  setupInProgressCount: number;
  pendingCount: number;
  activeCount: number;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(): Promise<PlatformStats> {
    return this.prisma.$transaction(
      async (tx) => {
        const userCount = await tx.userAccount.count();
        const grouped = await tx.gym.groupBy({
          by: ['status'],
          _count: { _all: true },
        });
        const counts = new Map(
          grouped.map((row) => [row.status, row._count._all]),
        );
        return {
          userCount,
          setupInProgressCount: counts.get('setup_in_progress') ?? 0,
          pendingCount: counts.get('pending') ?? 0,
          activeCount: counts.get('active') ?? 0,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async activity(from: unknown, to: unknown): Promise<{
    from: string;
    to: string;
    accountsCreated: number;
    gymsSubmitted: number;
    gymsActivated: number;
    subscriptionsStarted: number;
    subscriptionsExpired: number;
  }> {
    const range = parseRequiredDayRange(from, to);
    const occurred = { gte: range.start, lt: range.endExclusive };
    const [
      accountsCreated,
      gymsSubmitted,
      gymsActivated,
      subscriptionsStarted,
      subscriptionsExpired,
    ] = await Promise.all([
      this.prisma.userAccount.count({ where: { createdAt: occurred } }),
      this.prisma.gym.count({ where: { submittedAt: occurred } }),
      this.prisma.gym.count({ where: { activatedAt: occurred } }),
      this.prisma.subscription.count({ where: { startedAt: occurred } }),
      this.prisma.subscription.count({ where: { expiredAt: occurred } }),
    ]);
    return {
      from: range.from,
      to: range.to,
      accountsCreated,
      gymsSubmitted,
      gymsActivated,
      subscriptionsStarted,
      subscriptionsExpired,
    };
  }

  async getOperations(now = new Date()): Promise<OperationsDashboard> {
    const since = new Date(now.getTime() - NEW_REGISTRATION_WINDOW_MS);
    const counts = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1`;
        const grouped = await tx.gym.groupBy({
          by: ['status'],
          _count: { _all: true },
        });
        const byStatus = new Map(
          grouped.map((row) => [row.status, row._count._all]),
        );
        const activeGyms = byStatus.get('active') ?? 0;
        const inactiveGyms = byStatus.get('inactive') ?? 0;
        const suspendedGyms = byStatus.get('suspended') ?? 0;
        const archivedGyms = byStatus.get('archived') ?? 0;
        const totalGyms = [...byStatus.values()].reduce(
          (sum, count) => sum + count,
          0,
        );
        const [
          newRegistrations,
          totalMembers,
          totalGymOwners,
          totalStaffUsers,
          subscriptions,
          plans,
          memberGyms,
          staffGyms,
          membershipGyms,
          expenseGyms,
          messageGyms,
          subscriptionGyms,
          activities,
        ] = await Promise.all([
          tx.gym.count({ where: { submittedAt: { gte: since } } }),
          tx.member.count({ where: { leftAt: null } }),
          tx.userAccount.count({ where: { role: { name: 'Gym_Owner' } } }),
          tx.staffMember.count(),
          tx.subscription.findMany({
            select: {
              id: true,
              gymId: true,
              status: true,
              currentPeriodEnd: true,
              createdAt: true,
              plan: { select: { code: true } },
            },
          }),
          tx.plan.findMany({
            select: { code: true },
            orderBy: { code: 'asc' },
          }),
          tx.member.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.staffMember.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.membership.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.expense.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.message.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.subscription.groupBy({ by: ['gymId'], _count: { _all: true } }),
          tx.auditLog.findMany({
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 20,
            select: {
              id: true,
              action: true,
              targetType: true,
              targetId: true,
              gymId: true,
              createdAt: true,
            },
          }),
        ]);
        return {
          totalGyms,
          activeGyms,
          inactiveGyms,
          suspendedGyms,
          archivedGyms,
          newRegistrations,
          totalMembers,
          totalGymOwners,
          totalStaffUsers,
          subscriptionDistribution: distribute(
            subscriptions,
            plans.map((plan) => plan.code),
            totalGyms,
            now,
          ),
          featureUsage: {
            members: memberGyms.length,
            staff: staffGyms.length,
            memberships: membershipGyms.length,
            expenses: expenseGyms.length,
            messages: messageGyms.length,
            subscriptions: subscriptionGyms.length,
          },
          recentActivities: activities.map((row) => ({
            id: row.id,
            action: row.action,
            targetType: row.targetType,
            targetId: row.targetId,
            gymId: row.gymId,
            createdAt: row.createdAt.toISOString(),
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      ...counts,
      storageUsage: await readLogoStorage(),
      apiUsage: readApiUsage(),
      systemHealth: { api: 'up', database: 'up' },
      errorMonitoring: { recent: readRecentErrors() },
    };
  }
}

function distribute(
  rows: DistributionRow[],
  planCodes: string[],
  totalGyms: number,
  now: Date,
): OperationsDashboard['subscriptionDistribution'] {
  const byGym = new Map<string, DistributionRow[]>();
  for (const row of rows) {
    const group = byGym.get(row.gymId);
    if (group) {
      group.push(row);
    } else {
      byGym.set(row.gymId, [row]);
    }
  }
  const counts = new Map(planCodes.map((code) => [code, 0]));
  let assigned = 0;
  for (const group of byGym.values()) {
    const current = pickCurrent(group.filter((row) => isInEffect(row, now)));
    if (!current) {
      continue;
    }
    assigned += 1;
    const code = current.plan.code;
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return {
    none: totalGyms - assigned,
    plans: [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, gymCount]) => ({ code, gymCount })),
  };
}
