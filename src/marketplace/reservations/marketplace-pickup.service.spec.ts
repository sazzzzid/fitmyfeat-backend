import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplacePickupService } from './marketplace-pickup.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const MEMBER = '77777777-7777-4777-8777-777777777777';
const OTHER_BRANCH = '12121212-1212-4212-8212-121212121212';
const BRANCH = '13131313-1313-4313-8313-131313131313';
const PRODUCT = '88888888-8888-4888-8888-888888888888';
const RESERVATION = '99999999-9999-4999-8999-999999999999';

describe('MarketplacePickupService', () => {
  const db = fakeCounter();
  const service = new MarketplacePickupService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, gymName: 'Iron Works' });
    db.members.set(MEMBER, {
      id: MEMBER,
      gymId: GYM,
      fullName: 'Rahul Sharma',
      contact: '9876543210',
      branchId: OTHER_BRANCH,
      membership: {
        status: 'active' as const,
        currentPeriodStart: new Date('2020-01-01T00:00:00.000Z'),
        currentPeriodEnd: new Date('2020-02-01T00:00:00.000Z'),
        frozenAt: null,
      },
    });
    db.branches.set(BRANCH, { id: BRANCH, name: 'Counter' });
    db.branches.set(OTHER_BRANCH, { id: OTHER_BRANCH, name: 'Annex' });
    db.products.set(PRODUCT, { id: PRODUCT, name: 'Whey Protein 1kg', quantity: 3 });
    db.reservations.set(RESERVATION, reservation());
  });

  it('records split counter payments and hands the product over once', async () => {
    await expect(service.recordBalance(OWNER, RESERVATION, balance(50000, 'cash', 'cash-part-01'))).rejects.toThrow(
      'Reservation is not ready for pickup',
    );
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    await service.recordBalance(OWNER, RESERVATION, balance(40000, 'cash', 'cash-part-01'));
    await service.recordBalance(OWNER, RESERVATION, balance(50000, 'upi', 'upi-part-01'));
    const card = await service.counter(OWNER, RESERVATION);
    expect(card.balancePaidPaise).toBe(90000);
    expect(card.balanceOutstandingPaise).toBe(0);
    expect(card.membershipStatus).toBe('expired');
    expect(card.branchChanged).toBe(true);
    expect(card.readyForHandover).toBe(true);

    const receipt = await service.handover(OWNER, RESERVATION, {
      confirm: true,
      memberConfirmed: true,
      idempotencyKey: 'handover-0001',
    });
    expect(receipt.status).toBe('picked_up');
    expect(receipt.finalPaise).toBe(100000);
    expect(receipt.advancePaise).toBe(10000);
    expect(receipt.balancePaise).toBe(90000);
    expect(receipt.payments.map((row) => row.kind).sort()).toEqual(['advance', 'balance', 'balance']);
    expect(db.products.get(PRODUCT)?.quantity).toBe(2);
    expect(db.movements).toHaveLength(1);

    const replay = await service.handover(OWNER, RESERVATION, {
      confirm: true,
      memberConfirmed: true,
      idempotencyKey: 'handover-0001',
    });
    expect(replay.pickedUpAt).toBe(receipt.pickedUpAt);
    expect(db.products.get(PRODUCT)?.quantity).toBe(2);
    await expect(
      service.handover(OWNER, RESERVATION, {
        confirm: true,
        memberConfirmed: true,
        idempotencyKey: 'handover-0002',
      }),
    ).rejects.toThrow('Reservation was already picked up');
    expect(db.movements).toHaveLength(1);
  });

  it('rejects a short balance, an overpayment, and handover without confirmation', async () => {
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    await service.recordBalance(OWNER, RESERVATION, balance(90000, 'card', 'card-part-01'));
    await expect(service.recordBalance(OWNER, RESERVATION, balance(1, 'cash', 'extra-paise-1'))).rejects.toThrow(
      'Balance payment is more than the amount due',
    );
    db.payments.length = 0;
    await service.recordBalance(OWNER, RESERVATION, balance(80000, 'cash', 'short-cash-01'));
    await expect(
      service.handover(OWNER, RESERVATION, { confirm: true, memberConfirmed: true, idempotencyKey: 'handover-short' }),
    ).rejects.toThrow('Balance payment does not match the amount due');
    expect(db.reservations.get(RESERVATION)?.status).toBe('ready_for_pickup');
    expect(db.products.get(PRODUCT)?.quantity).toBe(3);
  });

  it('applies one authorized discount across two methods and keeps the rows', async () => {
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    const adjusted = await service.adjust(OWNER, RESERVATION, { adjustmentPaise: -10000, reason: 'Damaged tin' });
    expect(adjusted.balanceDuePaise).toBe(80000);
    await service.recordBalance(OWNER, RESERVATION, balance(30000, 'cash', 'split-cash-01'));
    await service.recordBalance(OWNER, RESERVATION, balance(50000, 'other', 'split-other-1'));
    const receipt = await service.handover(OWNER, RESERVATION, {
      confirm: true,
      memberConfirmed: false,
      collectorName: 'Asha Sharma',
      idempotencyKey: 'handover-other',
    });
    expect(receipt.collectedBy).toBe('Asha Sharma');
    expect(receipt.adjustmentPaise).toBe(-10000);
    expect(receipt.finalPaise).toBe(90000);
    expect(db.adjustments).toHaveLength(1);
    expect(db.payments.filter((row) => row.kind === 'balance')).toHaveLength(2);
  });

  it('returns a ready reservation to confirmed without touching stock when the product is not at the counter', async () => {
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    const card = await service.unready(OWNER, RESERVATION, { reason: 'Tin is not on the shelf' });
    expect(card.status).toBe('payment_verified');
    expect(db.products.get(PRODUCT)?.quantity).toBe(3);
    expect(db.movements).toHaveLength(0);
  });

  it('finds a reservation by member identity when the number is not available', async () => {
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    const found = await service.search(OWNER, undefined, 'rahul');
    expect(found.matches).toHaveLength(1);
    expect(found.matches[0]?.reservationNumber).toBe('RSV-COUNTER1');
    const awaiting = await service.list(OWNER, 'awaiting');
    expect(awaiting.pickups).toHaveLength(1);
    const completed = await service.list(OWNER, 'completed');
    expect(completed.pickups).toHaveLength(0);
    await expect(service.receipt(OWNER, RESERVATION)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not accept a second handover key after the first pickup', async () => {
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    await service.recordBalance(OWNER, RESERVATION, balance(90000, 'cash', 'full-cash-01'));
    await service.handover(OWNER, RESERVATION, {
      confirm: true,
      memberConfirmed: true,
      idempotencyKey: 'handover-once-1',
    });
    await expect(
      service.handover(OWNER, RESERVATION, {
        confirm: true,
        memberConfirmed: false,
        collectorName: 'Someone Else',
        idempotencyKey: 'handover-twice',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.pickups).toHaveLength(1);
  });

  it('takes the handed-over unit from the reservation branch so branch totals stay in step', async () => {
    db.branchStocks.push(
      { productId: PRODUCT, branchId: BRANCH, stockOnHand: 2, availability: true },
      { productId: PRODUCT, branchId: OTHER_BRANCH, stockOnHand: 1, availability: true },
    );
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    await service.recordBalance(OWNER, RESERVATION, balance(90000, 'cash', 'branch-cash-01'));
    await service.handover(OWNER, RESERVATION, { confirm: true, memberConfirmed: true, idempotencyKey: 'branch-hand-01' });
    expect(db.branchStocks.find((row) => row.branchId === BRANCH)?.stockOnHand).toBe(1);
    expect(db.branchStocks.find((row) => row.branchId === OTHER_BRANCH)?.stockOnHand).toBe(1);
    expect(db.products.get(PRODUCT)?.quantity).toBe(2);
  });

  it('does not hand over when the reservation branch has no stock row', async () => {
    db.branchStocks.push({ productId: PRODUCT, branchId: OTHER_BRANCH, stockOnHand: 3, availability: true });
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    await service.recordBalance(OWNER, RESERVATION, balance(90000, 'cash', 'branch-cash-02'));
    await expect(
      service.handover(OWNER, RESERVATION, { confirm: true, memberConfirmed: true, idempotencyKey: 'branch-hand-02' }),
    ).rejects.toThrow('Product is not available for pickup');
    expect(db.reservations.get(RESERVATION)?.status).toBe('ready_for_pickup');
    expect(db.products.get(PRODUCT)?.quantity).toBe(3);
  });
});

function balance(amountPaise: number, method: string, idempotencyKey: string) {
  return { amountPaise, method, idempotencyKey };
}

function reservation() {
  return {
    id: RESERVATION,
    gymId: GYM,
    productId: PRODUCT,
    memberId: MEMBER,
    branchId: BRANCH,
    status: 'payment_verified',
    reservationNumber: 'RSV-COUNTER1',
    quantity: 1,
    totalPaise: 100000,
    advancePaise: 10000,
    remainingPaise: 90000,
    productName: 'Whey Protein 1kg',
    productSku: 'WHEY-1',
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-01T00:00:00.000Z'),
  };
}

interface Payment {
  id: string;
  gymId: string;
  reservationId: string;
  kind: string;
  method: string;
  amountPaise: number;
  note: string | null;
  actorUserId: string;
  idempotencyKey: string | null;
  createdAt: Date;
}

function fakeCounter() {
  const gyms = new Map<string, { id: string; ownerId: string; gymName: string }>();
  const members = new Map<string, {
    id: string;
    gymId: string;
    fullName: string;
    contact: string;
    branchId: string | null;
    membership: { status: 'active' | 'frozen'; currentPeriodStart: Date; currentPeriodEnd: Date; frozenAt: Date | null } | null;
  }>();
  const branches = new Map<string, { id: string; name: string }>();
  const products = new Map<string, { id: string; name: string; quantity: number }>();
  const reservations = new Map<string, ReturnType<typeof reservation>>();
  const payments: Payment[] = [];
  const adjustments: Array<{ id: string; gymId: string; reservationId: string; amountPaise: number; reason: string; actorUserId: string; createdAt: Date }> = [];
  const pickups: Array<Record<string, unknown> & { reservationId: string; gymId: string; idempotencyKey: string; memberConfirmed: boolean; collectorName: string | null; pickedUpAt: Date }> = [];
  const movements: Array<Record<string, unknown>> = [];
  const changes: Array<Record<string, unknown>> = [];
  const branchStocks: Array<{ productId: string; branchId: string; stockOnHand: number; availability: boolean }> = [];

  const db = {
    gyms,
    members,
    branches,
    branchStocks,
    products,
    reservations,
    payments,
    adjustments,
    pickups,
    movements,
    $queryRaw: async () => [],
    $transaction: async <T>(callback: (tx: never) => Promise<T>) => callback(db as never),
    gym: {
      findUnique: async ({ where }: { where: { ownerId?: string } }) =>
        [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null,
    },
    member: {
      findMany: async ({ where }: { where?: { gymId?: string } } = {}) =>
        [...members.values()].filter((row) => !where?.gymId || row.gymId === where.gymId),
      findUnique: async ({ where }: { where: { id: string } }) => members.get(where.id) ?? null,
    },
    gymBranch: {
      findUnique: async ({ where }: { where: { id: string } }) => branches.get(where.id) ?? null,
    },
    marketplaceProduct: {
      findUnique: async ({ where }: { where: { id: string } }) => products.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { quantity: number } }) => {
        const row = products.get(where.id);
        if (!row) throw new Error('missing product');
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceReservation: {
      findMany: async ({ where }: { where?: { gymId?: string; status?: { in?: string[] } } } = {}) =>
        [...reservations.values()].filter((row) => {
          if (where?.gymId && row.gymId !== where.gymId) return false;
          if (where?.status?.in && !where.status.in.includes(row.status)) return false;
          return true;
        }),
      findUnique: async ({ where }: { where: { id: string } }) => reservations.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
        const row = reservations.get(where.id);
        if (!row) throw new Error('missing reservation');
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceCounterPayment: {
      findMany: async ({ where }: { where?: { reservationId?: string; kind?: string } } = {}) =>
        payments.filter((row) => {
          if (where?.reservationId && row.reservationId !== where.reservationId) return false;
          if (where?.kind && row.kind !== where.kind) return false;
          return true;
        }),
      findFirst: async ({ where }: { where: { gymId?: string; idempotencyKey?: string; reservationId?: string; kind?: string } }) =>
        payments.find((row) => {
          if (where.gymId && row.gymId !== where.gymId) return false;
          if (where.idempotencyKey && row.idempotencyKey !== where.idempotencyKey) return false;
          if (where.reservationId && row.reservationId !== where.reservationId) return false;
          if (where.kind && row.kind !== where.kind) return false;
          return true;
        }) ?? null,
      create: async ({ data }: { data: Omit<Payment, 'id' | 'createdAt' | 'note'> & { note?: string | null } }) => {
        const row: Payment = {
          ...data,
          id: randomUUID(),
          createdAt: new Date(),
          note: data.note ?? null,
          idempotencyKey: data.idempotencyKey ?? null,
        };
        payments.push(row);
        return row;
      },
    },
    marketplaceCounterAdjustment: {
      findMany: async ({ where }: { where?: { reservationId?: string } } = {}) =>
        adjustments.filter((row) => !where?.reservationId || row.reservationId === where.reservationId),
      create: async ({ data }: { data: { gymId: string; reservationId: string; amountPaise: number; reason: string; actorUserId: string } }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        adjustments.push(row);
        return row;
      },
    },
    marketplacePickup: {
      findFirst: async ({ where }: { where: { gymId: string; idempotencyKey: string } }) =>
        pickups.find((row) => row.gymId === where.gymId && row.idempotencyKey === where.idempotencyKey) ?? null,
      findUnique: async ({ where }: { where: { reservationId: string } }) =>
        pickups.find((row) => row.reservationId === where.reservationId) ?? null,
      create: async ({ data }: { data: Record<string, unknown> & { reservationId: string; gymId: string; idempotencyKey: string; memberConfirmed: boolean; collectorName: string | null; pickedUpAt: Date } }) => {
        pickups.push(data);
        return data;
      },
    },
    marketplaceStockMovement: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        movements.push(data);
        return data;
      },
    },
    marketplaceBranchStock: {
      findMany: async ({ where }: { where: { productId: string } }) =>
        branchStocks.filter((row) => row.productId === where.productId),
      update: async ({ where, data }: { where: { productId_branchId: { productId: string; branchId: string } }; data: { stockOnHand: number } }) => {
        const row = branchStocks.find(
          (item) => item.productId === where.productId_branchId.productId && item.branchId === where.productId_branchId.branchId,
        );
        if (!row) throw new Error('missing branch stock');
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceChange: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        changes.push(data);
        return data;
      },
    },
    reset() {
      gyms.clear();
      members.clear();
      branches.clear();
      branchStocks.length = 0;
      products.clear();
      reservations.clear();
      payments.length = 0;
      adjustments.length = 0;
      pickups.length = 0;
      movements.length = 0;
      changes.length = 0;
    },
  };
  return db;
}
