import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MarketplaceCounterPayment, MarketplaceReservation } from '@prisma/client';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { branchStocks, lockProduct, lockReservation, reservedCount } from '../inventory/marketplace-inventory.service.js';
import { MarketplaceActivityService } from '../reporting/marketplace-activity.service.js';
import { reportedStatus } from '../../gym/memberships/public.js';
import {
  ADJUSTMENT_INVALID,
  ALREADY_PICKED_UP,
  amountsMatch,
  AWAITING_STATUSES,
  BALANCE_MISMATCH,
  BALANCE_TOO_MUCH,
  balanceDue,
  canRecordCounterPayment,
  COMPLETED_STATUSES,
  CONFIRMED_STATUSES,
  COUNTER_DETAILS_INVALID,
  NOT_READY_FOR_PICKUP,
  parseAdjustment,
  parseBalancePayment,
  parseHandover,
  parsePickupSearch,
  PICKUP_MISMATCH,
  RECEIPT_NOT_READY,
  sameBalancePayment,
  type CounterMethod,
} from './marketplace-pickup.js';
import {
  GYM_NOT_FOUND,
  parseId,
  parseReason,
  PRODUCT_NOT_FOUND,
  RESERVATION_NOT_FOUND,
  RESERVATION_NOT_FULFILLABLE,
} from '../marketplace-rules.js';
import { RESERVATION_NOT_READY } from './marketplace-reservation.js';

type Db = Prisma.TransactionClient;

const PRODUCT_NOT_AT_COUNTER = 'Product is not available for pickup';

@Injectable()
export class MarketplacePickupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity?: MarketplaceActivityService,
  ) {}

  async list(ownerId: string, view: string | undefined) {
    const statuses = statusesFor(view);
    const gym = await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceReservation.findMany({
      where: { gymId: gym.id, status: { in: statuses } },
      orderBy: { createdAt: 'asc' },
    });
    return { pickups: await Promise.all(rows.map((row) => this.summary(row))) };
  }

  async search(ownerId: string, reservationNumber?: string, member?: string) {
    const query = parsePickupSearch({ reservationNumber, member });
    const gym = await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceReservation.findMany({
      where: {
        gymId: gym.id,
        status: { in: [...CONFIRMED_STATUSES, ...AWAITING_STATUSES, ...COMPLETED_STATUSES] },
      },
      orderBy: { createdAt: 'asc' },
    });
    const members = await this.prisma.member.findMany({ where: { gymId: gym.id } });
    const memberIds = new Set(
      members
        .filter((row) => query.member !== null && matchesMember(row, query.member))
        .map((row) => row.id),
    );
    const matches = rows.filter((row) => {
      const numberMatch =
        query.reservationNumber !== null &&
        row.reservationNumber.toLowerCase() === query.reservationNumber.toLowerCase();
      const memberMatch = query.member !== null && row.memberId !== null && memberIds.has(row.memberId);
      if (query.reservationNumber && query.member) {
        return numberMatch && memberMatch;
      }
      return numberMatch || memberMatch;
    });
    return { matches: await Promise.all(matches.map((row) => this.summary(row))) };
  }

  async counter(ownerId: string, reservationId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const reservation = await this.requireReservation(this.prisma, gym.id, parseId(reservationId));
    return this.counterView(reservation);
  }

  async recordBalance(ownerId: string, reservationId: string, body: object) {
    const submitted = parseBalancePayment(body);
    const id = parseId(reservationId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const gym = await this.ownedGym(tx, ownerId);
        const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
        if (!canRecordCounterPayment(reservation.status)) {
          throw new ConflictException(RESERVATION_NOT_READY);
        }
        const existing = await tx.marketplaceCounterPayment.findFirst({
          where: { gymId: gym.id, idempotencyKey: submitted.idempotencyKey },
        });
        if (existing) {
          if (existing.reservationId !== reservation.id || existing.kind !== 'balance' || !sameBalancePayment(existing, submitted)) {
            throw new ConflictException(PICKUP_MISMATCH);
          }
          return;
        }
        const due = await this.due(tx, reservation);
        const paid = await this.balancePaid(tx, reservation.id);
        if (paid + submitted.amountPaise > due) {
          throw new ConflictException(BALANCE_TOO_MUCH);
        }
        await tx.marketplaceCounterPayment.create({
          data: {
            gymId: gym.id,
            reservationId: reservation.id,
            kind: 'balance',
            method: submitted.method,
            amountPaise: submitted.amountPaise,
            note: submitted.note,
            actorUserId: ownerId,
            idempotencyKey: submitted.idempotencyKey,
          },
        });
        await this.audit(tx, ownerId, gym.id, 'balance_payment_recorded', submitted.method);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      throw new ConflictException(PICKUP_MISMATCH);
    }
    return this.counter(ownerId, id);
  }

  async adjust(ownerId: string, reservationId: string, body: object) {
    const submitted = parseAdjustment(body);
    const id = parseId(reservationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
      if (!canRecordCounterPayment(reservation.status)) {
        throw new ConflictException(RESERVATION_NOT_READY);
      }
      const adjustments = await tx.marketplaceCounterAdjustment.findMany({ where: { reservationId: reservation.id } });
      const next = [...adjustments.map((row) => row.amountPaise), submitted.amountPaise];
      let due: number;
      try {
        due = balanceDue(reservation.remainingPaise, next);
      } catch {
        throw new ConflictException(ADJUSTMENT_INVALID);
      }
      const paid = await this.balancePaid(tx, reservation.id);
      if (due < paid) {
        throw new ConflictException(ADJUSTMENT_INVALID);
      }
      await tx.marketplaceCounterAdjustment.create({
        data: {
          gymId: gym.id,
          reservationId: reservation.id,
          amountPaise: submitted.amountPaise,
          reason: submitted.reason,
          actorUserId: ownerId,
        },
      });
      await this.audit(tx, ownerId, gym.id, 'balance_adjusted', submitted.reason);
    });
    return this.counter(ownerId, id);
  }

  async unready(ownerId: string, reservationId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(reservationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
      if (reservation.status !== 'ready_for_pickup') {
        throw new ConflictException(NOT_READY_FOR_PICKUP);
      }
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'payment_verified' },
      });
      await this.audit(tx, ownerId, gym.id, 'pickup_unreadied', reason);
    });
    return this.counter(ownerId, id);
  }

  async handover(ownerId: string, reservationId: string, body: object) {
    const submitted = parseHandover(body);
    const id = parseId(reservationId);
    const now = new Date();
    try {
      await this.prisma.$transaction(async (tx) => {
        const gym = await this.ownedGym(tx, ownerId);
        const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
        const replay = await tx.marketplacePickup.findFirst({
          where: { gymId: gym.id, idempotencyKey: submitted.idempotencyKey },
        });
        if (replay) {
          if (replay.reservationId !== reservation.id || replay.memberConfirmed !== submitted.memberConfirmed || (replay.collectorName ?? null) !== submitted.collectorName) {
            throw new ConflictException(PICKUP_MISMATCH);
          }
          return;
        }
        const existing = await tx.marketplacePickup.findUnique({ where: { reservationId: reservation.id } });
        if (existing || reservation.status === 'picked_up' || reservation.status === 'fulfilled') {
          throw new ConflictException(ALREADY_PICKED_UP);
        }
        if (reservation.status !== 'ready_for_pickup') {
          throw new ConflictException(RESERVATION_NOT_FULFILLABLE);
        }
        await this.ensureAdvance(tx, gym.id, reservation, ownerId);
        const due = await this.due(tx, reservation);
        const paid = await this.balancePaid(tx, reservation.id);
        if (paid !== due || !amountsMatch(reservation.totalPaise, reservation.advancePaise, paid, due - reservation.remainingPaise)) {
          throw new ConflictException(BALANCE_MISMATCH);
        }
        await this.completePickup(tx, gym.id, reservation, ownerId, submitted, paid, due - reservation.remainingPaise, now);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      throw new ConflictException(ALREADY_PICKED_UP);
    }
    return this.receipt(ownerId, id);
  }

  async receipt(ownerId: string, reservationId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const reservation = await this.requireReservation(this.prisma, gym.id, parseId(reservationId));
    const pickup = await this.prisma.marketplacePickup.findUnique({ where: { reservationId: reservation.id } });
    if (!pickup || pickup.gymId !== gym.id) {
      throw new NotFoundException(RECEIPT_NOT_READY);
    }
    const payments = await this.prisma.marketplaceCounterPayment.findMany({
      where: { reservationId: reservation.id },
      orderBy: { createdAt: 'asc' },
    });
    return toReceipt(pickup, payments);
  }

  private async completePickup(
    tx: Db,
    gymId: string,
    reservation: MarketplaceReservation,
    actorId: string,
    submitted: { memberConfirmed: boolean; collectorName: string | null; idempotencyKey: string },
    balancePaise: number,
    adjustmentPaise: number,
    now: Date,
  ): Promise<void> {
    await lockProduct(tx, reservation.productId);
    const product = await tx.marketplaceProduct.findUnique({ where: { id: reservation.productId } });
    if (!product) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    const reserved = await reservedCount(tx, product.id, null, now);
    const quantity = reservation.quantity ?? 1;
    const branches = await branchStocks(tx, product.id);
    const branch = branches.find((row) => row.branchId === reservation.branchId);
    if (branches.length > 0 && (!branch || branch.stockOnHand < quantity)) {
      throw new ConflictException(PRODUCT_NOT_AT_COUNTER);
    }
    const next = branches.length > 0
      ? branches.reduce((sum, row) => sum + row.stockOnHand, 0) - quantity
      : product.quantity - quantity;
    if (next < 0 || next < reserved - quantity) {
      throw new ConflictException(PRODUCT_NOT_AT_COUNTER);
    }
    if (branch) {
      await tx.marketplaceBranchStock.update({
        where: { productId_branchId: { productId: product.id, branchId: branch.branchId } },
        data: { stockOnHand: branch.stockOnHand - quantity },
      });
    }
    const member = reservation.memberId
      ? await tx.member.findUnique({ where: { id: reservation.memberId }, include: { membership: true } })
      : null;
    const membershipStatus = membershipOf(member?.membership ?? null, now);
    const branchChanged = member?.branchId != null && reservation.branchId != null && member.branchId !== reservation.branchId;
    await tx.marketplaceProduct.update({ where: { id: product.id }, data: { quantity: next } });
    await this.activity?.stockLow(tx, actorId, gymId, product.id, next - Math.max(0, reserved - quantity));
    await tx.marketplaceReservation.update({ where: { id: reservation.id }, data: { status: 'picked_up' } });
    await tx.marketplaceStockMovement.create({
      data: {
        gymId,
        productId: product.id,
        branchId: reservation.branchId,
        reservationId: reservation.id,
        action: 'pickup',
        quantityBefore: product.quantity,
        quantityAfter: next,
        reservedBefore: reserved,
        reservedAfter: Math.max(0, reserved - quantity),
        reason: 'Product handover',
        actorUserId: actorId,
      },
    });
    await tx.marketplacePickup.create({
      data: {
        gymId,
        reservationId: reservation.id,
        reservationNumber: reservation.reservationNumber,
        memberId: reservation.memberId,
        memberName: member?.fullName ?? 'Member',
        memberContact: member?.contact ?? '',
        membershipStatus,
        memberConfirmed: submitted.memberConfirmed,
        collectorName: submitted.collectorName,
        branchId: reservation.branchId,
        memberBranchId: member?.branchId ?? null,
        branchChanged,
        productName: reservation.productName ?? product.name,
        productSku: reservation.productSku,
        quantity,
        totalPaise: reservation.totalPaise,
        advancePaise: reservation.advancePaise,
        balancePaise,
        adjustmentPaise,
        finalPaise: reservation.advancePaise + balancePaise,
        actorUserId: actorId,
        idempotencyKey: submitted.idempotencyKey,
        pickedUpAt: now,
      },
    });
    await this.audit(tx, actorId, gymId, 'pickup_confirmed', reservation.reservationNumber);
  }

  private async ensureAdvance(tx: Db, gymId: string, reservation: MarketplaceReservation, actorId: string): Promise<void> {
    const existing = await tx.marketplaceCounterPayment.findFirst({
      where: { reservationId: reservation.id, kind: 'advance' },
    });
    if (existing) {
      return;
    }
    await tx.marketplaceCounterPayment.create({
      data: {
        gymId,
        reservationId: reservation.id,
        kind: 'advance',
        method: 'upi',
        amountPaise: reservation.advancePaise,
        actorUserId: actorId,
      },
    });
  }

  private async due(tx: Db, reservation: MarketplaceReservation): Promise<number> {
    const adjustments = await tx.marketplaceCounterAdjustment.findMany({ where: { reservationId: reservation.id } });
    return balanceDue(reservation.remainingPaise, adjustments.map((row) => row.amountPaise));
  }

  private async balancePaid(tx: Db, reservationId: string): Promise<number> {
    const rows = await tx.marketplaceCounterPayment.findMany({ where: { reservationId, kind: 'balance' } });
    return rows.reduce((sum, row) => sum + row.amountPaise, 0);
  }

  private async summary(reservation: MarketplaceReservation) {
    const payments = await this.prisma.marketplaceCounterPayment.findMany({ where: { reservationId: reservation.id } });
    const adjustments = await this.prisma.marketplaceCounterAdjustment.findMany({ where: { reservationId: reservation.id } });
    const balancePaidPaise = payments.filter((row) => row.kind === 'balance').reduce((sum, row) => sum + row.amountPaise, 0);
    const adjustmentPaise = adjustments.reduce((sum, row) => sum + row.amountPaise, 0);
    const member = reservation.memberId
      ? await this.prisma.member.findUnique({ where: { id: reservation.memberId } })
      : null;
    return {
      reservationId: reservation.id,
      reservationNumber: reservation.reservationNumber,
      status: reservation.status,
      memberId: reservation.memberId,
      memberName: member?.fullName ?? null,
      productName: reservation.productName,
      totalPaise: reservation.totalPaise,
      advancePaise: reservation.advancePaise,
      balanceDuePaise: reservation.remainingPaise + adjustmentPaise,
      balancePaidPaise,
      readyForHandover: reservation.status === 'ready_for_pickup' && balancePaidPaise === reservation.remainingPaise + adjustmentPaise,
    };
  }

  private async counterView(reservation: MarketplaceReservation) {
    const [payments, adjustments, member, branch, memberBranch] = await Promise.all([
      this.prisma.marketplaceCounterPayment.findMany({ where: { reservationId: reservation.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.marketplaceCounterAdjustment.findMany({ where: { reservationId: reservation.id }, orderBy: { createdAt: 'asc' } }),
      reservation.memberId
        ? this.prisma.member.findUnique({ where: { id: reservation.memberId }, include: { membership: true } })
        : Promise.resolve(null),
      reservation.branchId ? this.prisma.gymBranch.findUnique({ where: { id: reservation.branchId } }) : Promise.resolve(null),
      Promise.resolve(null as { id: string; name: string } | null),
    ]);
    const memberBranchRow = member?.branchId
      ? await this.prisma.gymBranch.findUnique({ where: { id: member.branchId } })
      : memberBranch;
    const adjustmentPaise = adjustments.reduce((sum, row) => sum + row.amountPaise, 0);
    const balancePaidPaise = payments.filter((row) => row.kind === 'balance').reduce((sum, row) => sum + row.amountPaise, 0);
    const balanceDuePaise = reservation.remainingPaise + adjustmentPaise;
    return {
      ...(await this.summary(reservation)),
      memberContact: member?.contact ?? null,
      membershipStatus: membershipOf(member?.membership ?? null, new Date()),
      branchId: reservation.branchId,
      branchName: branch?.name ?? null,
      memberBranchId: member?.branchId ?? null,
      memberBranchName: memberBranchRow?.name ?? null,
      branchChanged: member?.branchId != null && reservation.branchId != null && member.branchId !== reservation.branchId,
      productSku: reservation.productSku,
      quantity: reservation.quantity,
      remainingPaise: reservation.remainingPaise,
      adjustmentPaise,
      balanceOutstandingPaise: balanceDuePaise - balancePaidPaise,
      payments: payments.map(toPayment),
      adjustments: adjustments.map((row) => ({
        id: row.id,
        amountPaise: row.amountPaise,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private async ownedGym(db: Db | PrismaService, ownerId: string) {
    const gym = await db.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async requireReservation(db: Db | PrismaService, gymId: string, reservationId: string) {
    const reservation = await db.marketplaceReservation.findUnique({ where: { id: reservationId } });
    if (!reservation || reservation.gymId !== gymId) {
      throw new NotFoundException(RESERVATION_NOT_FOUND);
    }
    return reservation;
  }

  private async audit(tx: Db, actorId: string, gymId: string, action: string, reason: string): Promise<void> {
    await tx.marketplaceChange.create({ data: { actorUserId: actorId, gymId, action, reason } });
  }
}

function statusesFor(view: string | undefined): Array<'payment_verified' | 'paid' | 'ready_for_pickup' | 'picked_up' | 'fulfilled'> {
  if (view === 'confirmed') {
    return [...CONFIRMED_STATUSES];
  }
  if (view === 'awaiting' || view === undefined) {
    return [...AWAITING_STATUSES];
  }
  if (view === 'completed') {
    return [...COMPLETED_STATUSES];
  }
  throw new BadRequestException(COUNTER_DETAILS_INVALID);
}

function matchesMember(member: { fullName: string; contact: string | null }, query: string): boolean {
  const needle = query.toLowerCase();
  return member.fullName.toLowerCase().includes(needle) || (member.contact ?? '').toLowerCase().includes(needle);
}

function membershipOf(
  membership: { status: 'active' | 'frozen'; currentPeriodStart: Date; currentPeriodEnd: Date; frozenAt: Date | null } | null,
  now: Date,
): 'active' | 'expiringSoon' | 'frozen' | 'expired' | 'none' {
  if (!membership) {
    return 'none';
  }
  return reportedStatus(membership, now);
}

function toPayment(row: MarketplaceCounterPayment) {
  return {
    id: row.id,
    kind: row.kind,
    method: row.method as CounterMethod,
    amountPaise: row.amountPaise,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

function toReceipt(
  pickup: {
    reservationNumber: string;
    pickedUpAt: Date;
    memberName: string;
    memberContact: string;
    membershipStatus: string;
    memberConfirmed: boolean;
    collectorName: string | null;
    productName: string;
    productSku: string | null;
    quantity: number;
    totalPaise: number;
    advancePaise: number;
    balancePaise: number;
    adjustmentPaise: number;
    finalPaise: number;
    branchId: string | null;
    branchChanged: boolean;
    status?: string;
  },
  payments: readonly MarketplaceCounterPayment[],
) {
  return {
    reservationNumber: pickup.reservationNumber,
    status: 'picked_up' as const,
    pickedUpAt: pickup.pickedUpAt.toISOString(),
    memberName: pickup.memberName,
    memberContact: pickup.memberContact,
    membershipStatus: pickup.membershipStatus,
    collectedBy: pickup.memberConfirmed ? 'member' : pickup.collectorName,
    productName: pickup.productName,
    productSku: pickup.productSku,
    quantity: pickup.quantity,
    totalPaise: pickup.totalPaise,
    advancePaise: pickup.advancePaise,
    balancePaise: pickup.balancePaise,
    adjustmentPaise: pickup.adjustmentPaise,
    finalPaise: pickup.finalPaise,
    branchId: pickup.branchId,
    branchChanged: pickup.branchChanged,
    payments: payments.map(toPayment),
  };
}
