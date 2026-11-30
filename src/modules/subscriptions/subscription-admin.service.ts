import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BillingInterval, Plan, Prisma, Subscription } from '@prisma/client';
import { PLAN_CURRENCY } from '../../common/constants/plan-currency.js';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { featuresFrom, isPlanCode } from '../plans/plan-values.js';
import { addBillingInterval, addTrialDays } from './billing-period.js';
import { SUBSCRIPTION_ERRORS as ERR } from './subscription-errors.js';
import { isInEffect, reportedStatus } from './subscription-state.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ORGANIZATION_NOT_FOUND = 'Organization was not found';
const ORGANIZATION_ARCHIVED = 'Organization is archived';
const PLAN_ALREADY_ASSIGNED = 'Plan is already assigned';
const STATUS_CHANGE_NOT_ALLOWED = 'Subscription status does not allow this change';
const PERIOD_ENDED = 'Subscription period has ended';

type Tx = Prisma.TransactionClient;
type SubscriptionRow = Subscription & { plan: Plan };

export type PlanChange = 'upgrade' | 'downgrade' | 'switch';

@Injectable()
export class SubscriptionAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async history(gymId: string) {
    await this.requireGym(this.prisma, gymId);
    const rows = await this.prisma.subscription.findMany({
      where: { gymId },
      include: { plan: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const now = new Date();
    return { subscriptions: rows.map((row) => toHistoryItem(row, now)) };
  }

  async assign(gymId: string, body: { planCode?: string; trial?: unknown }, actorId?: string) {
    const trial = readTrial(body.trial);
    const code = readPlanCode(body.planCode);
    this.assertGymId(gymId);
    try {
      return await this.prisma.$transaction(async (tx) => {
      await lockGym(tx, gymId);
      const plan = await findAvailablePlan(tx, code);
      const now = new Date();
      const rows = await tx.subscription.findMany({ where: { gymId } });
      if (rows.some((row) => isInEffect(row, now))) {
        throw new ConflictException(ERR.alreadyInEffect);
      }
      if (!trial) {
        const item = toHistoryItem(await startPaid(tx, gymId, plan, now), now);
        await recordSubscription(tx, actorId, gymId, item.id, 'subscription_assigned', {
          planCode: item.planCode,
        });
        return item;
      }
      if (plan.trialDays === 0) {
        throw new ConflictException(ERR.noTrial);
      }
      if (rows.some((row) => row.status === 'trialing')) {
        throw new ConflictException(ERR.trialUsed);
      }
      const periodEnd = addTrialDays(now, plan.trialDays);
      const created = await tx.subscription.create({
        data: {
          gymId,
          planId: plan.id,
          status: 'trialing',
          ...snapshotOf(plan),
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          startedAt: now,
          expiredAt: periodEnd,
        },
        include: { plan: true },
      });
      const item = toHistoryItem(created, now);
      await recordSubscription(tx, actorId, gymId, item.id, 'subscription_assigned', {
        planCode: item.planCode,
      });
      return item;
    });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ERR.trialUsed);
      }
      throw error;
    }
  }

  async change(gymId: string, body: { planCode?: string }, actorId?: string) {
    const code = readPlanCode(body.planCode);
    this.assertGymId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await lockGym(tx, gymId);
      const plan = await findAvailablePlan(tx, code);
      const now = new Date();
      const current = await currentSubscription(tx, gymId, now);
      if (current.planId === plan.id) {
        throw new ConflictException(PLAN_ALREADY_ASSIGNED);
      }
      const previousPrice = current.priceMonthlyPaise ?? current.plan.priceMonthlyPaise;
      const change = classifyChange(previousPrice, plan.priceMonthlyPaise);
      await tx.subscription.update({
        where: { id: current.id },
        data: { currentPeriodEnd: now, expiredAt: now },
      });
      const created = await startPaid(tx, gymId, plan, now);
      const item = toHistoryItem(created, now);
      await recordSubscription(tx, actorId, gymId, item.id, 'subscription_changed', {
        planCode: item.planCode,
        change,
      });
      return { change, subscription: item };
    });
  }

  async suspend(gymId: string, actorId?: string) {
    this.assertGymId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await lockGym(tx, gymId);
      const now = new Date();
      const current = await currentSubscription(tx, gymId, now);
      if (current.status !== 'active' && current.status !== 'trialing') {
        throw new ConflictException(STATUS_CHANGE_NOT_ALLOWED);
      }
      const saved = await tx.subscription.update({
        where: { id: current.id },
        data: { status: 'suspended' },
        include: { plan: true },
      });
      const item = toHistoryItem(saved, now);
      await recordSubscription(tx, actorId, gymId, item.id, 'subscription_suspended', {
        planCode: item.planCode,
      });
      return item;
    });
  }

  async resume(gymId: string, actorId?: string) {
    this.assertGymId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await lockGym(tx, gymId);
      const now = new Date();
      const rows = await tx.subscription.findMany({
        where: { gymId, status: 'suspended' },
        include: { plan: true },
      });
      const suspended = rows
        .filter((row) => row.currentPeriodEnd !== null)
        .sort((left, right) => {
          const byEnd =
            (right.currentPeriodEnd?.getTime() ?? 0) -
            (left.currentPeriodEnd?.getTime() ?? 0);
          return byEnd !== 0 ? byEnd : right.createdAt.getTime() - left.createdAt.getTime();
        })[0];
      if (!suspended || suspended.currentPeriodEnd === null) {
        throw new ConflictException(STATUS_CHANGE_NOT_ALLOWED);
      }
      if (suspended.currentPeriodEnd.getTime() <= now.getTime()) {
        throw new ConflictException(PERIOD_ENDED);
      }
      if (
        (
          await tx.subscription.findMany({
            where: { gymId, status: { in: ['trialing', 'active'] } },
          })
        ).some((row) => isInEffect(row, now))
      ) {
        throw new ConflictException(ERR.alreadyInEffect);
      }
      const saved = await tx.subscription.update({
        where: { id: suspended.id },
        data: { status: 'active' },
        include: { plan: true },
      });
      const item = toHistoryItem(saved, now);
      await recordSubscription(tx, actorId, gymId, item.id, 'subscription_resumed', {
        planCode: item.planCode,
      });
      return item;
    });
  }

  private assertGymId(gymId: string): void {
    if (!UUID.test(gymId)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
  }

  private async requireGym(
    db: PrismaService | Tx,
    gymId: string,
  ): Promise<void> {
    if (!UUID.test(gymId)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const gym = await db.gym.findUnique({ where: { id: gymId } });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
  }
}

function readPlanCode(value: unknown): string {
  if (!isPlanCode(value)) {
    throw new BadRequestException(ERR.selectionInvalid);
  }
  return value;
}

function readTrial(value: unknown): boolean {
  if (value === undefined) {
    return false;
  }
  if (typeof value !== 'boolean') {
    throw new BadRequestException(ERR.selectionInvalid);
  }
  return value;
}

function classifyChange(previous: number, next: number): PlanChange {
  if (next > previous) {
    return 'upgrade';
  }
  if (next < previous) {
    return 'downgrade';
  }
  return 'switch';
}

async function lockGym(tx: Tx, gymId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "gyms" WHERE "id" = ${gymId}::uuid FOR UPDATE
  `;
  if (rows.length === 0) {
    throw new NotFoundException(ORGANIZATION_NOT_FOUND);
  }
  const gym = await tx.gym.findUnique({ where: { id: gymId } });
  if (!gym) {
    throw new NotFoundException(ORGANIZATION_NOT_FOUND);
  }
  if (gym.status === 'archived') {
    throw new ConflictException(ORGANIZATION_ARCHIVED);
  }
}

async function findAvailablePlan(tx: Tx, code: string): Promise<Plan> {
  const plan = await tx.plan.findFirst({ where: { code, isActive: true } });
  if (!plan) {
    throw new NotFoundException(ERR.planNotFound);
  }
  return plan;
}

async function currentSubscription(
  tx: Tx,
  gymId: string,
  now: Date,
): Promise<SubscriptionRow> {
  const rows = await tx.subscription.findMany({
    where: { gymId },
    include: { plan: true },
  });
  const current = rows.find((row) => isInEffect(row, now));
  if (!current) {
    throw new ConflictException(STATUS_CHANGE_NOT_ALLOWED);
  }
  return current;
}

async function startPaid(
  tx: Tx,
  gymId: string,
  plan: Plan,
  now: Date,
): Promise<SubscriptionRow> {
  const periodEnd = addBillingInterval(now, plan.billingInterval);
  return tx.subscription.create({
    data: {
      gymId,
      planId: plan.id,
      status: 'active',
      ...snapshotOf(plan),
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      startedAt: now,
      expiredAt: periodEnd,
    },
    include: { plan: true },
  });
}

function snapshotOf(plan: Plan) {
  return {
    planName: plan.name,
    priceMonthlyPaise: plan.priceMonthlyPaise,
    featureFlags: [...plan.featureFlags],
    maxMembers: plan.maxMembers,
    maxStaff: plan.maxStaff,
    maxBranches: plan.maxBranches,
    maxStorageBytes: plan.maxStorageBytes,
    billingInterval: plan.billingInterval,
  };
}

async function recordSubscription(
  tx: Tx,
  actorId: string | undefined,
  gymId: string,
  subscriptionId: string,
  action: string,
  detail: Record<string, string>,
): Promise<void> {
  if (!actorId) {
    return;
  }
  await tx.auditLog.create({
    data: {
      gymId,
      actorUserId: actorId,
      action,
      targetType: 'subscription',
      targetId: subscriptionId,
      detail,
    },
  });
}

function toHistoryItem(row: SubscriptionRow, now: Date) {
  const pending = row.status === 'pending_payment';
  const flags = pending ? row.plan.featureFlags : row.featureFlags;
  return {
    id: row.id,
    status: reportedStatus(row, now),
    planCode: row.plan.code,
    planName: pending ? row.plan.name : (row.planName ?? ''),
    priceMonthlyPaise: pending ? row.plan.priceMonthlyPaise : (row.priceMonthlyPaise ?? 0),
    currency: PLAN_CURRENCY,
    billingInterval: (pending ? row.plan.billingInterval : row.billingInterval) as BillingInterval,
    featureFlags: [...flags],
    features: featuresFrom(flags),
    maxMembers: pending ? row.plan.maxMembers : row.maxMembers,
    maxStaff: pending ? row.plan.maxStaff : row.maxStaff,
    maxBranches: pending ? row.plan.maxBranches : row.maxBranches,
    maxStorageBytes: pending ? row.plan.maxStorageBytes : row.maxStorageBytes,
    currentPeriodStart: row.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
