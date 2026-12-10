import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplacePaymentService } from './marketplace-payment.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const MEMBER = '77777777-7777-4777-8777-777777777777';
const PRODUCT = '88888888-8888-4888-8888-888888888888';
const RESERVATION = '99999999-9999-4999-8999-999999999999';

describe('MarketplacePaymentService', () => {
  const db = fakePayments();
  const service = new MarketplacePaymentService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, gymName: 'Iron Works' });
    db.members.set(MEMBER, { id: MEMBER, gymId: GYM, fullName: 'Rahul Sharma' });
    db.products.set(PRODUCT, { id: PRODUCT, quantity: 4 });
    db.reservations.set(RESERVATION, reservation());
  });

  it('keeps a submitted payment under review until the owner records a credited bank result', async () => {
    const submitted = await service.submitPayment(OWNER, RESERVATION, body());
    expect(submitted.status).toBe('payment_under_review');
    expect(submitted.memberName).toBe('Rahul Sharma');
    expect(submitted.expectedPaise).toBe(10000);
    expect(submitted.reportedPaise).toBe(10000);
    expect(submitted.utr).toBe('123456789012');
    expect(submitted.attempts).toHaveLength(1);
    expect(db.reservations.get(RESERVATION)?.status).not.toBe('payment_verified');

    await expect(service.approvePayment(OWNER, RESERVATION, {})).rejects.toThrow(
      'Payment details are not valid',
    );
    await expect(service.approvePayment(OWNER, RESERVATION, { bankStatus: 'pending' })).rejects.toThrow(
      'Pending payments cannot be approved',
    );
    expect(db.reservations.get(RESERVATION)?.status).toBe('payment_under_review');
    expect(db.changes.some((row) => row.action === 'payment_still_pending')).toBe(true);

    const approved = await service.approvePayment(OWNER, RESERVATION, { bankStatus: 'credited' });
    expect(approved.status).toBe('payment_verified');
    expect(approved.attempts[0]?.reviewState).toBe('approved');
    expect(db.movements.some((row) => row.action === 'confirmation')).toBe(true);
    expect(db.changes.some((row) => row.action === 'payment_approved')).toBe(true);
  });

  it('rejects a failed bank result and keeps the proof', async () => {
    await service.submitPayment(OWNER, RESERVATION, body({ idempotencyKey: 'failed-payment-1' }));
    await expect(service.approvePayment(OWNER, RESERVATION, { bankStatus: 'failed' })).rejects.toThrow(
      'Failed payments cannot be approved',
    );
    const stored = db.reservations.get(RESERVATION);
    expect(stored?.status).toBe('payment_rejected');
    expect(db.proofs).toHaveLength(1);
    expect(db.proofs[0]?.reviewState).toBe('rejected');
    expect(db.movements.some((row) => row.action === 'cancellation')).toBe(false);
  });

  it('flags the same UTR and blocks a second successful approval', async () => {
    await service.submitPayment(OWNER, RESERVATION, body());
    await service.approvePayment(OWNER, RESERVATION, { bankStatus: 'credited' });
    const second = randomUUID();
    db.reservations.set(second, reservation({ id: second }));
    const submitted = await service.submitPayment(OWNER, second, body({ idempotencyKey: 'second-utr-1' }));
    expect(submitted.duplicateUtr).toBe(true);
    expect(submitted.status).toBe('payment_under_review');
    await expect(service.approvePayment(OWNER, second, { bankStatus: 'credited' })).rejects.toThrow(
      'UTR is already used by another successful payment',
    );
    expect(db.reservations.get(second)?.status).toBe('payment_under_review');
    expect(db.proofs.filter((row) => row.reviewState === 'approved')).toHaveLength(1);
  });

  it('sends the wrong amount and the wrong UPI id out of normal approval', async () => {
    const mismatch = await service.submitPayment(
      OWNER,
      RESERVATION,
      body({ amountPaise: 9000, idempotencyKey: 'wrong-amount-1' }),
    );
    expect(mismatch.status).toBe('payment_mismatch');
    await expect(service.approvePayment(OWNER, RESERVATION, { bankStatus: 'credited' })).rejects.toThrow(
      'Payment amount does not match the reservation advance',
    );
    expect(db.reservations.get(RESERVATION)?.upiId).toBe('gym@okbank');

    db.reservations.set(RESERVATION, reservation());
    db.proofs.length = 0;
    const wrongAccount = await service.submitPayment(
      OWNER,
      RESERVATION,
      body({ paidToUpi: 'other@okbank', idempotencyKey: 'wrong-upi-1' }),
    );
    expect(wrongAccount.status).toBe('reconciliation_required');
    expect(wrongAccount.upiId).toBe('gym@okbank');
    expect(db.reconciliations[0]?.kind).toBe('wrong_account');
    await expect(service.approvePayment(OWNER, RESERVATION, { bankStatus: 'credited' })).rejects.toThrow(
      'Payment was not received in the configured UPI account',
    );
  });

  it('lets the member try again after rejection and retries the same upload once', async () => {
    await service.submitPayment(OWNER, RESERVATION, body());
    await expect(service.rejectPayment(OWNER, RESERVATION, {})).rejects.toThrow(
      'Marketplace values are not valid',
    );
    const rejected = await service.rejectPayment(OWNER, RESERVATION, { reason: 'Fake screenshot' });
    expect(rejected.status).toBe('payment_rejected');
    expect(db.movements).toHaveLength(0);
    const correctedBody = body({ utr: '123456789013', idempotencyKey: 'corrected-1' });
    const corrected = await service.submitPayment(OWNER, RESERVATION, correctedBody);
    expect(corrected.status).toBe('payment_under_review');
    expect(corrected.attempts).toHaveLength(2);

    const again = await service.submitPayment(OWNER, RESERVATION, correctedBody);
    expect(again.attempts).toHaveLength(2);
    await expect(
      service.submitPayment(OWNER, RESERVATION, { ...correctedBody, utr: '123456789014' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('records a duplicate credit and a mistaken approval without deleting the approved payment', async () => {
    await service.submitPayment(OWNER, RESERVATION, body());
    await service.approvePayment(OWNER, RESERVATION, { bankStatus: 'credited' });
    const corrected = await service.correctPayment(OWNER, RESERVATION, { reason: 'Approved the wrong transfer' });
    expect(corrected.attempts[0]?.reviewState).toBe('approved');
    expect(corrected.status).toBe('reconciliation_required');
    expect(db.reconciliations.some((row) => row.kind === 'mistaken_approval')).toBe(true);

    const second = randomUUID();
    db.reservations.set(second, reservation({ id: second }));
    await service.submitPayment(OWNER, second, body({ utr: '223456789012', idempotencyKey: 'verified-second-1' }));
    await service.approvePayment(OWNER, second, { bankStatus: 'credited' });
    const duplicate = await service.submitPayment(
      OWNER,
      second,
      body({ utr: '123456789099', idempotencyKey: 'second-credit-1' }),
    );
    expect(duplicate.status).toBe('reconciliation_required');
    expect(duplicate.attempts[0]?.reviewState).toBe('approved');
    expect(duplicate.attempts[1]?.reviewState).toBe('duplicate_payment');
    expect(db.proofs.filter((row) => row.reviewState === 'approved').length).toBeGreaterThan(0);
    expect(db.reconciliations.some((row) => row.kind === 'duplicate_payment')).toBe(true);
  });

  it('flags a repeated screenshot, stores an internal note, and escalates without approving', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(8),
    ]);
    const file = { buffer: png, mimetype: 'image/png', size: png.length };
    await service.submitPayment(OWNER, RESERVATION, body(), file);
    const second = randomUUID();
    db.reservations.set(second, reservation({ id: second }));
    const flagged = await service.submitPayment(
      OWNER,
      second,
      body({ idempotencyKey: 'same-screenshot-1' }),
      file,
    );
    expect(flagged.duplicateScreenshot).toBe(true);

    const noted = await service.addNote(OWNER, RESERVATION, { note: 'Checked the merchant app. Credit is visible.' });
    expect(noted.notes).toEqual([
      expect.objectContaining({ note: 'Checked the merchant app. Credit is visible.' }),
    ]);

    db.reservations.set(RESERVATION, reservation({
      status: 'payment_under_review',
      paymentDeadline: new Date(Date.now() - 60_000),
    }));
    const queue = await service.queue(OWNER);
    const row = queue.verifications.find((item) => item.reservationId === RESERVATION);
    expect(row?.escalated).toBe(true);
    expect(row?.status).toBe('payment_under_review');
    expect(db.proofs.length).toBeGreaterThan(0);
    expect(db.changes.some((row) => row.action === 'payment_verification_escalated')).toBe(true);
  });

  it('expires a payment that arrives after the hold and does not open reconciliation', async () => {
    db.reservations.set(
      RESERVATION,
      reservation({
        paymentDeadline: new Date(Date.now() - 60_000),
        holdExpiresAt: new Date(Date.now() - 60_000),
      }),
    );
    await expect(
      service.submitPayment(OWNER, RESERVATION, body({ idempotencyKey: 'late-payment-1' })),
    ).rejects.toThrow('Reservation expired');
    expect(db.reservations.get(RESERVATION)?.status).toBe('expired');
    expect(db.proofs).toHaveLength(0);
    expect(db.reconciliations).toHaveLength(0);
    expect(db.movements.some((row) => row.action === 'cancellation')).toBe(true);
    expect(db.products.get(PRODUCT)?.quantity).toBe(4);
  });
});

function body(overrides: Record<string, unknown> = {}) {
  return {
    amountPaise: 10000,
    utr: '123456789012',
    paidAt: new Date(Date.now() - 60_000).toISOString(),
    payerUpi: 'rahul@okaxis',
    paidToUpi: 'gym@okbank',
    idempotencyKey: 'payment-attempt-1',
    ...overrides,
  };
}

function reservation(overrides: Record<string, unknown> = {}) {
  return {
    id: RESERVATION,
    gymId: GYM,
    productId: PRODUCT,
    memberId: MEMBER,
    branchId: null,
    status: 'awaiting_payment',
    paymentMethod: 'upi',
    reservationNumber: 'RSV-TESTNUMBER1',
    quantity: 1,
    advancePaise: 10000,
    upiId: 'gym@okbank',
    beneficiaryName: 'Iron Works',
    paymentInstruction: 'Pay the gym',
    productName: 'Whey Protein 1kg',
    paymentDeadline: new Date(Date.now() + 30 * 60_000),
    holdExpiresAt: new Date(Date.now() + 30 * 60_000),
    paymentEscalatedAt: null,
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-01T00:00:00.000Z'),
    ...overrides,
  };
}

interface Proof {
  id: string;
  gymId: string;
  reservationId: string;
  amountPaise: number | null;
  utr: string | null;
  utrKey: string | null;
  paidAt: Date | null;
  payerUpi: string | null;
  paidToUpi: string | null;
  comment: string | null;
  reviewState: string;
  rejectionReason: string | null;
  screenshotSha256: string | null;
  duplicateUtr: boolean;
  duplicateScreenshot: boolean;
  idempotencyKey: string | null;
  storedName: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  attemptNumber: number;
  lastBankStatus: string | null;
  createdAt: Date;
}

function fakePayments() {
  const gyms = new Map<string, { id: string; ownerId: string; gymName: string }>();
  const members = new Map<string, { id: string; gymId: string; fullName: string }>();
  const products = new Map<string, { id: string; quantity: number }>();
  const reservations = new Map<string, ReturnType<typeof reservation>>();
  const proofs: Proof[] = [];
  const notes: Array<{ id: string; gymId: string; reservationId: string; proofId: string | null; actorUserId: string; body: string; createdAt: Date }> = [];
  const reconciliations: Array<{ id: string; gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string; status: string; kind: string; createdAt: Date }> = [];
  const changes: Array<{ id: string; actorUserId: string; gymId: string; action: string; reason: string; createdAt: Date }> = [];
  const movements: Array<Record<string, unknown> & { action?: string }> = [];

  const db = {
    gyms,
    members,
    products,
    reservations,
    proofs,
    reconciliations,
    changes,
    movements,
    $queryRaw: async () => [],
    $transaction: async <T>(callback: (tx: never) => Promise<T>) => callback(db as never),
    gym: {
      findUnique: async ({ where }: { where: { id?: string; ownerId?: string } }) => {
        if (where.id) {
          return gyms.get(where.id) ?? null;
        }
        return [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null;
      },
    },
    member: {
      findUnique: async ({ where }: { where: { id: string } }) => members.get(where.id) ?? null,
    },
    marketplaceProduct: {
      findUnique: async ({ where }: { where: { id: string } }) => products.get(where.id) ?? null,
    },
    marketplaceReservation: {
      findUnique: async ({ where }: { where: { id: string } }) => reservations.get(where.id) ?? null,
      findMany: async ({ where }: { where?: { gymId?: string; productId?: string; status?: { in?: string[] } } } = {}) =>
        [...reservations.values()].filter((row) => {
          if (where?.gymId && row.gymId !== where.gymId) return false;
          if (where?.productId && row.productId !== where.productId) return false;
          if (where?.status?.in && !where.status.in.includes(row.status)) return false;
          return true;
        }),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = reservations.get(where.id);
        if (!row) throw new Error('missing reservation');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
    marketplacePaymentProof: {
      findUnique: async ({ where }: { where: { id: string } }) => proofs.find((row) => row.id === where.id) ?? null,
      findFirst: async ({ where }: { where: { gymId?: string; idempotencyKey?: string | null } }) =>
        proofs.find((row) => row.gymId === where.gymId && row.idempotencyKey === where.idempotencyKey) ?? null,
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { reservationId?: string; utrKey?: string; reviewState?: string; screenshotSha256?: string };
        orderBy?: { attemptNumber?: 'asc' | 'desc' };
      } = {}) => {
        const rows = proofs.filter((row) => {
          if (where?.reservationId && row.reservationId !== where.reservationId) return false;
          if (where?.utrKey && row.utrKey !== where.utrKey) return false;
          if (where?.reviewState && row.reviewState !== where.reviewState) return false;
          if (where?.screenshotSha256 && row.screenshotSha256 !== where.screenshotSha256) return false;
          return true;
        });
        const direction = orderBy?.attemptNumber === 'desc' ? -1 : 1;
        return rows.sort((left, right) => (left.attemptNumber - right.attemptNumber) * direction);
      },
      create: async ({ data }: { data: Partial<Proof> }) => {
        const row = {
          id: randomUUID(),
          reviewState: 'under_review',
          duplicateUtr: false,
          duplicateScreenshot: false,
          attemptNumber: 1,
          lastBankStatus: null,
          rejectionReason: null,
          comment: null,
          storedName: null,
          contentType: null,
          sizeBytes: null,
          screenshotSha256: null,
          createdAt: new Date(),
          ...data,
        } as Proof;
        proofs.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Proof> }) => {
        const row = proofs.find((item) => item.id === where.id);
        if (!row) throw new Error('missing proof');
        Object.assign(row, data);
        return row;
      },
    },
    marketplacePaymentNote: {
      create: async ({ data }: { data: { gymId: string; reservationId: string; proofId: string | null; actorUserId: string; body: string } }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        notes.push(row);
        return row;
      },
      findMany: async ({ where }: { where?: { reservationId?: string } } = {}) =>
        notes.filter((row) => !where?.reservationId || row.reservationId === where.reservationId),
    },
    marketplaceReconciliation: {
      create: async ({
        data,
      }: {
        data: { gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string; kind: string };
      }) => {
        const row = { id: randomUUID(), status: 'open', createdAt: new Date(), ...data };
        reconciliations.push(row);
        return row;
      },
      findMany: async ({ where }: { where?: { reservationId?: string } } = {}) =>
        reconciliations.filter((row) => !where?.reservationId || row.reservationId === where.reservationId),
    },
    marketplaceChange: {
      create: async ({ data }: { data: { actorUserId: string; gymId: string; action: string; reason: string } }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        changes.push(row);
        return row;
      },
    },
    marketplaceStockMovement: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        movements.push(data);
        return { id: randomUUID(), ...data };
      },
    },
    marketplaceCounterPayment: {
      create: async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data }),
    },
    reset() {
      gyms.clear();
      members.clear();
      products.clear();
      reservations.clear();
      proofs.length = 0;
      notes.length = 0;
      reconciliations.length = 0;
      changes.length = 0;
      movements.length = 0;
    },
  };
  return db;
}
