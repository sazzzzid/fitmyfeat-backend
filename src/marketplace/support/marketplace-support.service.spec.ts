import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceSupportService } from './marketplace-support.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const MEMBER = '77777777-7777-4777-8777-777777777777';
const RESERVATION = '99999999-9999-4999-8999-999999999999';
const PRODUCT = '88888888-8888-4888-8888-888888888888';

describe('MarketplaceSupportService', () => {
  const db = fakeSupport();
  const service = new MarketplaceSupportService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER });
    db.members.set(MEMBER, { id: MEMBER, gymId: GYM, fullName: 'Rahul Sharma', contact: '9876543210', accountStatus: 'active', leftAt: null });
    db.products.set(PRODUCT, { id: PRODUCT, gymId: GYM, quantity: 4 });
    db.reservations.set(RESERVATION, reservation());
  });

  it('stores a text request, warns about a duplicate, and does not create a reservation', async () => {
    const first = await service.createRequest(OWNER, requestBody());
    expect(first.status).toBe('submitted');
    expect(first.possibleDuplicateRequestIds).toEqual([]);
    const second = await service.createRequest(OWNER, requestBody({ productName: 'Whey Protein' }));
    expect(second.possibleDuplicateRequestIds).toEqual([first.id]);
    expect(db.reservations.size).toBe(1);
    await service.setRequestStatus(OWNER, first.id, { status: 'in_review' });
    await expect(service.setRequestStatus(OWNER, first.id, { status: 'not_available' })).rejects.toThrow(
      'A reason is required',
    );
    const closed = await service.setRequestStatus(OWNER, second.id, {
      status: 'closed',
      reason: 'Duplicate',
      duplicateOfId: first.id,
    });
    expect(closed.status).toBe('closed');
    expect(closed.duplicateOfId).toBe(first.id);
  });

  it('rejects a new request from a member who has left', async () => {
    db.members.get(MEMBER)!.leftAt = new Date();
    await expect(service.createRequest(OWNER, requestBody())).rejects.toThrow('Member account is not active');
    expect(db.requests).toHaveLength(0);
  });

  it('cancels through review and records a refund only after the transfer is confirmed', async () => {
    const created = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'member_changed_mind' });
    expect(created.status).toBe('requested');
    const approved = await service.setCancellationStatus(OWNER, created.id, { status: 'approved' });
    expect(db.reservations.get(RESERVATION)?.status).toBe('cancelled');
    expect(approved.refund?.status).toBe('requested');
    expect(approved.refund?.amountPaise).toBe(10000);
    expect(approved.refund?.advancePaise).toBe(10000);
    await expect(
      service.setRefundStatus(OWNER, created.id, {
        status: 'refunded',
        confirmTransfer: true,
        method: 'upi',
        transactionReference: '123456789012',
        refundedAt: new Date().toISOString(),
      }),
    ).rejects.toThrow('Refund status cannot change that way');
    await service.setRefundStatus(OWNER, created.id, { status: 'approved' });
    await service.setRefundStatus(OWNER, created.id, { status: 'refund_pending' });
    const refunded = await service.setRefundStatus(OWNER, created.id, {
      status: 'refunded',
      confirmTransfer: true,
      method: 'upi',
      transactionReference: '123456789012',
      refundedAt: new Date().toISOString(),
    });
    expect(refunded.refund?.status).toBe('refunded');
    expect(db.products.get(PRODUCT)?.quantity).toBe(4);
    expect(db.movements).toHaveLength(1);
  });

  it('does not open a refund when the advance was never verified', async () => {
    db.reservations.get(RESERVATION)!.status = 'awaiting_payment';
    const created = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'member_changed_mind' });
    const approved = await service.setCancellationStatus(OWNER, created.id, { status: 'approved' });
    expect(db.reservations.get(RESERVATION)?.status).toBe('cancelled');
    expect(approved.refund).toBeNull();
  });

  it('refunds the advance row and balance payments that were recorded', async () => {
    db.balances.push(
      { reservationId: RESERVATION, kind: 'advance', amountPaise: 10000 },
      { reservationId: RESERVATION, kind: 'balance', amountPaise: 25000 },
    );
    db.reservations.get(RESERVATION)!.status = 'ready_for_pickup';
    const created = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'member_changed_mind' });
    const approved = await service.setCancellationStatus(OWNER, created.id, { status: 'approved' });
    expect(approved.refund?.advancePaise).toBe(10000);
    expect(approved.refund?.amountPaise).toBe(35000);
  });

  it('does not approve a cancellation after the product was picked up', async () => {
    const created = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'member_changed_mind' });
    db.reservations.get(RESERVATION)!.status = 'picked_up';
    await expect(service.setCancellationStatus(OWNER, created.id, { status: 'approved' })).rejects.toThrow(
      'Reservation cannot be cancelled',
    );
    expect(db.reservations.get(RESERVATION)?.status).toBe('picked_up');
    expect(db.movements).toHaveLength(0);
  });

  it('does not open a second cancellation and lets support resolve a complaint with notes', async () => {
    const created = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'payment_issue' });
    await expect(service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'other', note: 'again' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await service.setCancellationStatus(OWNER, created.id, { status: 'rejected', reason: 'Member still wants it' });
    const again = await service.createCancellation(OWNER, { reservationId: RESERVATION, reason: 'cannot_visit' });
    expect(again.status).toBe('requested');

    const complaint = await service.createComplaint(OWNER, {
      memberId: MEMBER,
      reservationId: RESERVATION,
      category: 'refund_not_received',
      description: 'The advance was not returned',
    });
    expect(complaint.ticketNumber.startsWith('CMP-')).toBe(true);
    expect(complaint.assignedUserId).toBe(OWNER);
    await expect(service.setComplaintStatus(OWNER, complaint.id, { status: 'resolved', resolution: 'too soon' })).rejects.toThrow(
      'Complaint status cannot change that way',
    );
    const resolved = await service.setComplaintStatus(OWNER, complaint.id, {
      status: 'investigating',
    });
    expect(resolved.status).toBe('investigating');
    const done = await service.setComplaintStatus(OWNER, complaint.id, {
      status: 'resolved',
      resolution: 'Owner paid the refund by UPI',
    });
    expect(done.resolution).toBe('Owner paid the refund by UPI');
  });
});

function requestBody(overrides: Record<string, unknown> = {}) {
  return {
    memberId: MEMBER,
    productName: 'Whey Protein',
    brand: 'Ace',
    description: '1kg chocolate',
    categoryLabel: 'Supplement',
    variantLabel: '1kg',
    quantity: 1,
    ...overrides,
  };
}

function reservation() {
  return {
    id: RESERVATION,
    gymId: GYM,
    productId: PRODUCT,
    memberId: MEMBER,
    branchId: null,
    status: 'payment_verified',
    quantity: 1,
    advancePaise: 10000,
    createdAt: new Date(),
  };
}

function fakeSupport() {
  const gyms = new Map<string, { id: string; ownerId: string }>();
  const members = new Map<string, { id: string; gymId: string; fullName: string; contact: string; accountStatus: string; leftAt: Date | null }>();
  const products = new Map<string, { id: string; gymId: string; quantity: number }>();
  const reservations = new Map<string, ReturnType<typeof reservation>>();
  const requests: Array<Record<string, unknown> & { id: string; gymId: string; memberId: string; productNameKey: string; status: string; requestNumber: string; updatedAt: Date; escalatedAt: Date | null; createdAt: Date; flaggedAt: Date | null; productId: string | null; duplicateOfId: string | null }> = [];
  const cancellations: Array<Record<string, unknown> & { id: string; gymId: string; reservationId: string; status: string; requestNumber: string; updatedAt: Date; escalatedAt: Date | null; refund?: Record<string, unknown> | null }> = [];
  const complaints: Array<Record<string, unknown> & { id: string; gymId: string; status: string; ticketNumber: string; updatedAt: Date; escalatedAt: Date | null }> = [];
  const movements: Array<Record<string, unknown>> = [];
  const changes: Array<Record<string, unknown>> = [];
  const balances: Array<{ reservationId: string; kind: string; amountPaise: number }> = [];

  const db = {
    gyms,
    members,
    products,
    reservations,
    requests,
    movements,
    balances,
    $queryRaw: async () => [],
    $transaction: async <T>(callback: (tx: never) => Promise<T>) => callback(db as never),
    gym: {
      findUnique: async ({ where }: { where: { ownerId?: string } }) =>
        [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null,
    },
    member: {
      findUnique: async ({ where }: { where: { id: string } }) => members.get(where.id) ?? null,
      findMany: async () => [...members.values()],
    },
    marketplaceProduct: {
      findUnique: async ({ where }: { where: { id: string } }) => products.get(where.id) ?? null,
    },
    marketplaceReservation: {
      findMany: async ({ where }: { where?: { productId?: string } } = {}) =>
        [...reservations.values()].filter((row) => !where?.productId || row.productId === where.productId),
      findUnique: async ({ where }: { where: { id: string } }) => reservations.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
        const row = reservations.get(where.id);
        if (!row) throw new Error('missing reservation');
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceProductRequest: {
      findMany: async ({ where }: { where?: { gymId?: string; memberId?: string; productNameKey?: string; status?: string | { in?: string[] } } } = {}) =>
        requests.filter((row) => {
          if (where?.gymId && row.gymId !== where.gymId) return false;
          if (where?.memberId && row.memberId !== where.memberId) return false;
          if (where?.productNameKey && row.productNameKey !== where.productNameKey) return false;
          if (typeof where?.status === 'string' && row.status !== where.status) return false;
          if (where?.status && typeof where.status === 'object' && where.status.in && !where.status.in.includes(row.status)) return false;
          return true;
        }),
      findUnique: async ({ where }: { where: { id: string } }) => requests.find((row) => row.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          status: 'submitted',
          escalatedAt: null,
          flaggedAt: null,
          flagReason: null,
          productId: null,
          duplicateOfId: null,
          budgetPaise: null,
          note: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        } as unknown as (typeof requests)[number];
        requests.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = requests.find((item) => item.id === where.id);
        if (!row) throw new Error('missing request');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
    marketplaceProductRequestImage: {
      findMany: async () => [],
      count: async () => 0,
      create: async ({ data }: { data: Record<string, unknown> }) => data,
    },
    marketplaceProductRequestNote: {
      findMany: async () => [],
      create: async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), createdAt: new Date(), ...data }),
    },
    marketplaceCancellation: {
      findMany: async ({ where }: { where?: { gymId?: string; status?: string } } = {}) =>
        cancellations.filter((row) => (!where?.gymId || row.gymId === where.gymId) && (!where?.status || row.status === where.status)),
      findFirst: async ({ where }: { where: { reservationId: string; status: { in: string[] } } }) =>
        cancellations.find((row) => row.reservationId === where.reservationId && where.status.in.includes(row.status)) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) => cancellations.find((row) => row.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          status: 'requested',
          escalatedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          refund: null,
          ...data,
        } as unknown as (typeof cancellations)[number];
        cancellations.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = cancellations.find((item) => item.id === where.id);
        if (!row) throw new Error('missing cancellation');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
    marketplaceRefund: {
      create: async ({ data }: { data: Record<string, unknown> & { cancellationId: string } }) => {
        const refund = { id: randomUUID(), status: 'requested', method: null, transactionReference: null, refundedAt: null, note: null, storedName: null, createdAt: new Date(), ...data };
        const cancellation = cancellations.find((row) => row.id === data.cancellationId);
        if (cancellation) cancellation.refund = refund;
        return refund;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const cancellation = cancellations.find((row) => row.refund && (row.refund as { id: string }).id === where.id);
        if (!cancellation?.refund) throw new Error('missing refund');
        Object.assign(cancellation.refund, data);
        return cancellation.refund;
      },
    },
    marketplaceComplaint: {
      findMany: async () => complaints,
      findUnique: async ({ where }: { where: { id: string } }) => complaints.find((row) => row.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          status: 'submitted',
          resolution: null,
          escalatedAt: null,
          reservationId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        } as unknown as (typeof complaints)[number];
        complaints.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = complaints.find((item) => item.id === where.id);
        if (!row) throw new Error('missing complaint');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
    marketplaceComplaintImage: { count: async () => 0, create: async ({ data }: { data: Record<string, unknown> }) => data },
    marketplaceComplaintNote: { create: async ({ data }: { data: Record<string, unknown> }) => data },
    marketplaceCounterPayment: {
      findMany: async ({ where }: { where?: { reservationId?: string; kind?: string } } = {}) =>
        balances.filter((row) => (!where?.reservationId || row.reservationId === where.reservationId) && (!where?.kind || row.kind === where.kind)),
    },
    marketplaceStockMovement: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        movements.push(data);
        return data;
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
      products.clear();
      reservations.clear();
      requests.length = 0;
      cancellations.length = 0;
      complaints.length = 0;
      movements.length = 0;
      changes.length = 0;
      balances.length = 0;
    },
  };
  return db;
}
