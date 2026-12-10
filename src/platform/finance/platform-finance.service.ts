import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import {
  pageBody,
  parseOptionalDayRange,
  QUERY_INVALID,
} from '../../shared/http/pagination/list-query.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import {
  parseChargeStatus,
  parseSettlementMonth,
  type ChargeStatusName,
} from './platform-finance-values.js';
import { parseFinanceRange, inRupees } from '../../gym/finance/public.js';

const CHARGE_NOT_FOUND = 'Platform charge was not found';
const CHARGE_CANNOT_REFUND = 'Platform charge cannot be refunded';
const CHARGE_REFUNDED = 'Platform charge is already refunded';
const ONLY_PENDING = 'Only a pending payment can be marked failed';
const SUBSCRIPTION_NOT_FOUND = 'Subscription was not found';
const SETTLEMENT_EXISTS = 'Settlement already exists';

@Injectable()
export class PlatformFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async listPayments(
    status: unknown,
    query: {
      from?: string;
      to?: string;
      gymId?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ) {
    const parsed = parseChargeStatus(status);
    const range = parseOptionalDayRange(query.from, query.to);
    if (query.gymId !== undefined && !isUUID(query.gymId)) {
      throw new BadRequestException(QUERY_INVALID);
    }
    const rows = await this.prisma.platformCharge.findMany({
      where: {
        ...(parsed ? { status: parsed } : {}),
        ...(query.gymId ? { gymId: query.gymId } : {}),
        ...(range
          ? { recordedAt: { gte: range.start, lt: range.endExclusive } }
          : {}),
      },
      include: {
        gym: { select: { gymName: true } },
        subscription: {
          select: { planName: true, plan: { select: { name: true } } },
        },
      },
      orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
    });
    const payments = rows.map((row) => ({
      ...toCharge(row),
      gymName: row.gym.gymName,
      planName: row.subscription.planName ?? row.subscription.plan.name,
    }));
    return pageBody('payments', payments, query.limit, query.cursor, (row) => row.id);
  }

  async refund(id: string) {
    if (!isUUID(id)) {
      throw new NotFoundException(CHARGE_NOT_FOUND);
    }
    const now = new Date();
    try {
      const updated = await this.prisma.platformCharge.updateMany({
        where: { id, status: 'paid' },
        data: { status: 'refunded', refundedAt: now },
      });
      if (updated.count === 1) {
        const row = await this.prisma.platformCharge.findUniqueOrThrow({
          where: { id },
        });
        return toCharge(row);
      }
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
    const existing = await this.prisma.platformCharge.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(CHARGE_NOT_FOUND);
    }
    if (existing.status === 'refunded') {
      throw new ConflictException(CHARGE_REFUNDED);
    }
    throw new ConflictException(CHARGE_CANNOT_REFUND);
  }

  async failSubscription(id: string) {
    if (!isUUID(id)) {
      throw new NotFoundException(SUBSCRIPTION_NOT_FOUND);
    }
    const found = await this.prisma.subscription.findUnique({
      where: { id },
      select: { gymId: true },
    });
    if (!found) {
      throw new NotFoundException(SUBSCRIPTION_NOT_FOUND);
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "gyms" WHERE "id" = ${found.gymId}::uuid FOR UPDATE`;
      const row = await tx.subscription.findUnique({
        where: { id },
        include: { plan: true },
      });
      if (!row) {
        throw new NotFoundException(SUBSCRIPTION_NOT_FOUND);
      }
      if (row.status !== 'pending_payment') {
        throw new ConflictException(ONLY_PENDING);
      }
      await tx.subscription.update({
        where: { id },
        data: { status: 'failed' },
      });
      const charge = await tx.platformCharge.create({
        data: {
          gymId: row.gymId,
          subscriptionId: row.id,
          amountPaise: row.plan.priceMonthlyPaise,
          commissionPercent: 0,
          commissionPaise: 0,
          status: 'failed',
          recordedAt: now,
        },
      });
      return toCharge(charge);
    });
  }

  async listSettlements() {
    const rows = await this.prisma.settlement.findMany({
      orderBy: { month: 'desc' },
    });
    return {
      settlements: rows.map((row) => ({
        id: row.id,
        month: row.month,
        amount: inRupees(row.amountPaise),
        settledAt: row.settledAt.toISOString(),
      })),
    };
  }

  async settle(actorId: string, body: object) {
    const month = parseSettlementMonth(
      (body as { month?: unknown }).month,
      new Date(),
    );
    const charges = await this.prisma.platformCharge.findMany({
      where: {
        status: 'paid',
        recordedAt: { gte: month.start, lt: month.end },
      },
    });
    const amountPaise = charges.reduce((sum, row) => sum + row.commissionPaise, 0);
    try {
      const row = await this.prisma.settlement.create({
        data: {
          month: month.month,
          amountPaise,
          actorUserId: actorId,
        },
      });
      return {
        id: row.id,
        month: row.month,
        amount: inRupees(row.amountPaise),
        settledAt: row.settledAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(SETTLEMENT_EXISTS);
      }
      throw error;
    }
  }

  async platformReport(from: unknown, to: unknown) {
    const range = parseFinanceRange(from, to);
    const rows = await this.prisma.platformCharge.findMany({
      where: {
        OR: [
          { recordedAt: { gte: range.from, lt: range.toExclusive } },
          { refundedAt: { gte: range.from, lt: range.toExclusive } },
        ],
      },
    });
    let revenuePaise = 0;
    let refundedPaise = 0;
    let commissionPaise = 0;
    let failedPaise = 0;
    let failedCount = 0;
    for (const row of rows) {
      const recorded = inRange(row.recordedAt, range);
      const refunded = row.refundedAt !== null && inRange(row.refundedAt, range);
      if (recorded && (row.status === 'paid' || row.status === 'refunded')) {
        revenuePaise += row.amountPaise;
      }
      if (recorded && row.status === 'paid') {
        commissionPaise += row.commissionPaise;
      }
      if (recorded && row.status === 'failed') {
        failedPaise += row.amountPaise;
        failedCount += 1;
      }
      if (refunded) {
        refundedPaise += row.amountPaise;
      }
    }
    return {
      revenue: inRupees(revenuePaise),
      refunded: inRupees(refundedPaise),
      commission: inRupees(commissionPaise),
      failed: inRupees(failedPaise),
      failedCount,
      net: inRupees(revenuePaise - refundedPaise),
    };
  }
}

function inRange(
  value: Date,
  range: { from: Date; toExclusive: Date },
): boolean {
  return value >= range.from && value < range.toExclusive;
}

function toCharge(row: {
  id: string;
  gymId: string;
  subscriptionId: string;
  amountPaise: number;
  commissionPercent: number;
  commissionPaise: number;
  status: ChargeStatusName;
  recordedAt: Date;
  refundedAt: Date | null;
}) {
  return {
    id: row.id,
    gymId: row.gymId,
    subscriptionId: row.subscriptionId,
    amount: inRupees(row.amountPaise),
    commissionPercent: row.commissionPercent,
    commission: inRupees(row.commissionPaise),
    status: row.status,
    recordedAt: row.recordedAt.toISOString(),
    refundedAt: row.refundedAt?.toISOString() ?? null,
  };
}
