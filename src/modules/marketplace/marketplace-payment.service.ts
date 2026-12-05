import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MarketplacePaymentProof, MarketplaceReservation } from '@prisma/client';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { MarketplaceActivityService } from './marketplace-activity.service.js';
import { lockProduct, reservedCount } from './marketplace-inventory.service.js';
import { RESERVATION_EXPIRED } from './marketplace-inventory.js';
import {
  canRejectPayment,
  decideApproval,
  escalationDue,
  OPEN_PAYMENT_REVIEWS,
  parseBankStatus,
  parsePaymentNote,
  parsePaymentSubmission,
  PAYMENT_ACCOUNT_MISMATCH,
  PAYMENT_AMOUNT_MISMATCH,
  PAYMENT_DETAILS_INVALID,
  PAYMENT_FAILED,
  PAYMENT_PENDING,
  PAYMENT_SCREENSHOT_INVALID,
  PAYMENT_SCREENSHOT_NOT_FOUND,
  PAYMENT_UTR_DUPLICATE,
  routePaymentSubmission,
  samePaymentSubmission,
  screenshotHash,
  SUBMISSION_MISMATCH,
  utrKey,
  type PaymentSubmission,
} from './marketplace-payment.js';
import {
  GYM_NOT_FOUND,
  parseId,
  parseReason,
  RESERVATION_NOT_FOUND,
} from './marketplace-rules.js';
import { PAYMENT_NOT_RECONCILABLE, PAYMENT_NOT_REJECTABLE, PAYMENT_NOT_VERIFIABLE } from './marketplace-reservation.js';
import { parseOptionalUpi } from './marketplace-seller.js';
import {
  paymentProofImage,
  readPaymentProof,
  writePaymentProof,
  type SellerImageFile,
} from './marketplace-seller-files.js';

type Db = Prisma.TransactionClient;

@Injectable()
export class MarketplacePaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity?: MarketplaceActivityService,
  ) {}

  async submitPayment(
    ownerId: string,
    reservationId: string,
    body: object,
    file?: SellerImageFile,
  ) {
    const now = new Date();
    const submitted = parsePaymentSubmission(body, now);
    const image = file ? paymentProofImage(file) : undefined;
    if (file && !image) {
      throw new BadRequestException(PAYMENT_SCREENSHOT_INVALID);
    }
    const hash = file && image ? screenshotHash(file.buffer) : null;
    const id = parseId(reservationId);
    const decision = await this.prisma.$transaction((tx) =>
      this.prepareSubmission(tx, ownerId, id, submitted, hash, now),
    );
    if (decision.type === 'expired') {
      throw new ConflictException(RESERVATION_EXPIRED);
    }
    if (decision.type === 'replay') {
      return this.detail(ownerId, decision.reservationId);
    }
    const storedName = image && file ? await writePaymentProof(image.extension, file.buffer) : null;
    try {
      const stored = await this.prisma.$transaction((tx) =>
        this.storeSubmission(tx, ownerId, id, submitted, {
          hash,
          storedName,
          contentType: image?.contentType ?? null,
          sizeBytes: file?.size ?? null,
          now,
        }),
      );
      if (stored === 'expired') {
        throw new ConflictException(RESERVATION_EXPIRED);
      }
    } catch (error) {
      if (!isUniqueViolation(error) || !submitted.idempotencyKey) {
        throw error;
      }
      const gym = await this.ownedGym(this.prisma, ownerId);
      const existing = await this.prisma.marketplacePaymentProof.findFirst({
        where: { gymId: gym.id, idempotencyKey: submitted.idempotencyKey },
      });
      if (!existing || !samePaymentSubmission(existing, submitted, hash)) {
        throw new ConflictException(SUBMISSION_MISMATCH);
      }
    }
    return this.detail(ownerId, id);
  }

  async approvePayment(ownerId: string, reservationId: string, body: object) {
    const bankStatus = parseBankStatus(body);
    const id = parseId(reservationId);
    const now = new Date();
    try {
      const result = await this.prisma.$transaction((tx) =>
        this.approveInTransaction(tx, ownerId, id, bankStatus, now),
      );
      if (result.kind === 'pending') {
        throw new ConflictException(PAYMENT_PENDING);
      }
      if (result.kind === 'refuse') {
        throw new ConflictException(result.message);
      }
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(PAYMENT_UTR_DUPLICATE);
      }
      throw error;
    }
    return this.detail(ownerId, id);
  }

  async rejectPayment(ownerId: string, reservationId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(reservationId);
    const now = new Date();
    const expired = await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      let reservation = await this.requireReservation(tx, gym.id, id);
      reservation = await this.escalate(tx, reservation, ownerId, now);
      if (!canRejectPayment(reservation.status)) {
        throw new ConflictException(PAYMENT_NOT_REJECTABLE);
      }
      const latest = await this.latestProof(tx, reservation.id);
      const deadline = reservation.paymentDeadline ?? reservation.holdExpiresAt;
      if (latest) {
        await tx.marketplacePaymentProof.update({
          where: { id: latest.id },
          data: { reviewState: 'rejected', rejectionReason: reason, lastBankStatus: latest.lastBankStatus },
        });
      }
      if (deadline && deadline.getTime() <= now.getTime()) {
        await this.expireReservation(tx, reservation, ownerId, 'Payment rejected after the reservation expired', now);
        return true;
      }
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'payment_rejected' },
      });
      await this.audit(tx, ownerId, gym.id, 'payment_rejected', reason);
      await this.activity?.notify(tx, {
        gymId: gym.id,
        audience: 'owner',
        kind: 'payment_rejected',
        entityType: 'payment',
        entityId: reservation.id,
        title: 'Payment rejected',
      });
      return false;
    });
    if (expired) {
      throw new ConflictException(RESERVATION_EXPIRED);
    }
    return this.detail(ownerId, id);
  }

  async correctPayment(ownerId: string, reservationId: string, body: object) {
    const reason = parseReason(body);
    const paidTo = parseOptionalUpi(body);
    const id = parseId(reservationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await this.requireReservation(tx, gym.id, id);
      if (!canCorrect(reservation.status)) {
        throw new ConflictException(PAYMENT_NOT_RECONCILABLE);
      }
      const latest = await this.latestProof(tx, reservation.id);
      const expected = reservation.upiId ?? paidTo ?? latest?.paidToUpi ?? 'unspecified';
      const destination = paidTo ?? latest?.paidToUpi ?? expected;
      const kind =
        latest?.reviewState === 'duplicate_payment'
          ? 'duplicate_payment'
          : paidTo && reservation.upiId && paidTo !== reservation.upiId
            ? 'wrong_account'
            : 'mistaken_approval';
      await tx.marketplaceReconciliation.create({
        data: {
          gymId: gym.id,
          reservationId: reservation.id,
          expectedUpi: expected,
          paidToUpi: destination,
          kind,
        },
      });
      if (!keepsFulfilment(reservation.status)) {
        await tx.marketplaceReservation.update({
          where: { id: reservation.id },
          data: { status: 'reconciliation_required' },
        });
      }
      await this.audit(tx, ownerId, gym.id, 'payment_correction', reason);
    });
    return this.detail(ownerId, id);
  }

  async addNote(ownerId: string, reservationId: string, body: object) {
    const note = parsePaymentNote(body);
    const id = parseId(reservationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await this.requireReservation(tx, gym.id, id);
      const latest = await this.latestProof(tx, reservation.id);
      await tx.marketplacePaymentNote.create({
        data: {
          gymId: gym.id,
          reservationId: reservation.id,
          proofId: latest?.id ?? null,
          actorUserId: ownerId,
          body: note,
        },
      });
      await this.audit(tx, ownerId, gym.id, 'payment_internal_note', 'Internal payment note');
    });
    return this.detail(ownerId, id);
  }

  async queue(ownerId: string) {
    const now = new Date();
    const gym = await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceReservation.findMany({
      where: { gymId: gym.id, status: { in: [...OPEN_PAYMENT_REVIEWS] } },
      orderBy: { createdAt: 'asc' },
    });
    const verifications = [];
    for (const row of rows) {
      const reservation = await this.prisma.$transaction((tx) => this.escalate(tx, row, ownerId, now));
      verifications.push(await this.queueItem(reservation));
    }
    return { verifications };
  }

  async adminQueue(actorId: string) {
    const now = new Date();
    const rows = await this.prisma.marketplaceReservation.findMany({
      where: { status: { in: [...OPEN_PAYMENT_REVIEWS] } },
      orderBy: { createdAt: 'asc' },
    });
    const verifications = [];
    for (const row of rows) {
      const reservation = await this.prisma.$transaction((tx) => this.escalate(tx, row, actorId, now));
      const item = await this.queueItem(reservation);
      const gym = await this.prisma.gym.findUnique({ where: { id: reservation.gymId } });
      verifications.push({ ...item, gymId: reservation.gymId, gymName: gym?.gymName ?? null });
    }
    return { verifications };
  }

  async detail(ownerId: string, reservationId: string) {
    const id = parseId(reservationId);
    const now = new Date();
    const gym = await this.ownedGym(this.prisma, ownerId);
    const reservation = await this.prisma.$transaction(async (tx) => {
      const row = await this.requireReservation(tx, gym.id, id);
      return this.escalate(tx, row, ownerId, now);
    });
    return this.verificationView(reservation);
  }

  async adminDetail(actorId: string, reservationId: string) {
    const id = parseId(reservationId);
    const now = new Date();
    const reservation = await this.prisma.$transaction(async (tx) => {
      const row = await tx.marketplaceReservation.findUnique({ where: { id } });
      if (!row) {
        throw new NotFoundException(RESERVATION_NOT_FOUND);
      }
      return this.escalate(tx, row, actorId, now);
    });
    return this.verificationView(reservation);
  }

  async proofFile(ownerId: string, proofId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const proof = await this.proofOrThrow(parseId(proofId));
    if (proof.gymId !== gym.id) {
      throw new NotFoundException(PAYMENT_SCREENSHOT_NOT_FOUND);
    }
    return this.readProof(proof);
  }

  async adminProofFile(actorId: string, proofId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const proof = await this.proofOrThrow(parseId(proofId));
    await this.prisma.marketplaceChange.create({
      data: {
        actorUserId: actorId,
        gymId: proof.gymId,
        action: 'payment_proof_read',
        reason: 'Platform payment proof read',
        entityType: 'payment',
        entityId: proof.id,
      },
    });
    return this.readProof(proof);
  }

  private async prepareSubmission(
    tx: Db,
    ownerId: string,
    reservationId: string,
    submitted: PaymentSubmission,
    hash: string | null,
    now: Date,
  ): Promise<{ type: 'replay'; reservationId: string } | { type: 'expired' } | { type: 'ready' }> {
    const gym = await this.ownedGym(tx, ownerId);
    let reservation = await this.requireReservation(tx, gym.id, reservationId);
    reservation = await this.escalate(tx, reservation, ownerId, now);
    if (submitted.idempotencyKey) {
      const existing = await tx.marketplacePaymentProof.findFirst({
        where: { gymId: gym.id, idempotencyKey: submitted.idempotencyKey },
      });
      if (existing) {
        if (!samePaymentSubmission(existing, submitted, hash)) {
          throw new ConflictException(SUBMISSION_MISMATCH);
        }
        return { type: 'replay', reservationId: reservation.id };
      }
    }
    const route = routePaymentSubmission({
      status: reservation.status,
      paymentMethod: reservation.paymentMethod,
      advancePaise: reservation.advancePaise,
      expectedUpi: reservation.upiId,
      deadline: reservation.paymentDeadline ?? reservation.holdExpiresAt,
      now,
      amountPaise: submitted.amountPaise,
      paidToUpi: submitted.paidToUpi,
    });
    if (route.type === 'reject') {
      throw new ConflictException(route.message);
    }
    if (route.type === 'expire') {
      await this.expireReservation(tx, reservation, ownerId, 'Reservation expired', now);
      return { type: 'expired' };
    }
    return { type: 'ready' };
  }

  private async storeSubmission(
    tx: Db,
    ownerId: string,
    reservationId: string,
    submitted: PaymentSubmission,
    file: { hash: string | null; storedName: string | null; contentType: string | null; sizeBytes: number | null; now: Date },
  ): Promise<'stored' | 'expired' | 'replay'> {
    const gym = await this.ownedGym(tx, ownerId);
    const reservation = await this.requireReservation(tx, gym.id, reservationId);
    if (submitted.idempotencyKey) {
      const existing = await tx.marketplacePaymentProof.findFirst({
        where: { gymId: gym.id, idempotencyKey: submitted.idempotencyKey },
      });
      if (existing) {
        if (!samePaymentSubmission(existing, submitted, file.hash)) {
          throw new ConflictException(SUBMISSION_MISMATCH);
        }
        return 'replay';
      }
    }
    const route = routePaymentSubmission({
      status: reservation.status,
      paymentMethod: reservation.paymentMethod,
      advancePaise: reservation.advancePaise,
      expectedUpi: reservation.upiId,
      deadline: reservation.paymentDeadline ?? reservation.holdExpiresAt,
      now: file.now,
      amountPaise: submitted.amountPaise,
      paidToUpi: submitted.paidToUpi,
    });
    if (route.type === 'reject') {
      throw new ConflictException(route.message);
    }
    if (route.type === 'expire') {
      await this.expireReservation(tx, reservation, ownerId, 'Reservation expired', file.now);
      return 'expired';
    }
    const key = utrKey(submitted.utr);
    const utrRows = key ? await tx.marketplacePaymentProof.findMany({ where: { utrKey: key } }) : [];
    const hashRows = file.hash
      ? await tx.marketplacePaymentProof.findMany({ where: { screenshotSha256: file.hash } })
      : [];
    const previous = await tx.marketplacePaymentProof.findMany({ where: { reservationId: reservation.id } });
    await tx.marketplacePaymentProof.create({
      data: {
        gymId: gym.id,
        reservationId: reservation.id,
        storedName: file.storedName,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        amountPaise: submitted.amountPaise,
        utr: submitted.utr,
        utrKey: key,
        paidAt: submitted.paidAt,
        payerUpi: submitted.payerUpi,
        paidToUpi: submitted.paidToUpi,
        comment: submitted.comment,
        reviewState: route.reviewState,
        screenshotSha256: file.hash,
        duplicateUtr: utrRows.length > 0,
        duplicateScreenshot: hashRows.length > 0,
        idempotencyKey: submitted.idempotencyKey,
        actorUserId: ownerId,
        attemptNumber: previous.length + 1,
      },
    });
    if (!route.keepReservationStatus) {
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: route.reservationStatus as MarketplaceReservation['status'] },
      });
    }
    if (route.openReconciliation && route.reconciliationKind) {
      await tx.marketplaceReconciliation.create({
        data: {
          gymId: gym.id,
          reservationId: reservation.id,
          expectedUpi: reservation.upiId ?? submitted.paidToUpi,
          paidToUpi: submitted.paidToUpi,
          kind: route.reconciliationKind,
        },
      });
    }
    await this.audit(tx, ownerId, gym.id, auditAction(route.reviewState), auditReason(route.reviewState));
    await this.activity?.notify(tx, {
      gymId: gym.id,
      audience: 'owner',
      kind: 'payment_proof',
      entityType: 'payment',
      entityId: reservation.id,
      title: 'New payment proof',
    });
    return 'stored';
  }

  private async approveInTransaction(
    tx: Db,
    ownerId: string,
    reservationId: string,
    bankStatus: 'credited' | 'pending' | 'failed',
    now: Date,
  ): Promise<{ kind: 'approved' } | { kind: 'pending' } | { kind: 'refuse'; message: string }> {
    const gym = await this.ownedGym(tx, ownerId);
    let reservation = await this.requireReservation(tx, gym.id, reservationId);
    reservation = await this.escalate(tx, reservation, ownerId, now);
    const latest = await this.latestProof(tx, reservation.id);
    if (!latest) {
      return { kind: 'refuse', message: PAYMENT_NOT_VERIFIABLE };
    }
    const successfulUtrElsewhere = latest.utrKey
      ? (
          await tx.marketplacePaymentProof.findMany({
            where: { utrKey: latest.utrKey, reviewState: 'approved' },
          })
        ).some((row) => row.id !== latest.id)
      : false;
    const decision = decideApproval({
      reservationStatus: reservation.status,
      bankStatus,
      amountPaise: latest.amountPaise,
      advancePaise: reservation.advancePaise,
      paidToUpi: latest.paidToUpi,
      expectedUpi: reservation.upiId,
      utr: latest.utr,
      successfulUtrElsewhere,
    });
    if (decision.outcome === 'pending') {
      await tx.marketplacePaymentProof.update({
        where: { id: latest.id },
        data: { lastBankStatus: 'pending' },
      });
      await this.audit(tx, ownerId, gym.id, 'payment_still_pending', PAYMENT_PENDING);
      return { kind: 'pending' };
    }
    if (decision.outcome === 'refuse') {
      const refusal = await this.recordRefusal(tx, ownerId, gym.id, reservation, latest, decision.message, now);
      if (refusal === 'expired') {
        return { kind: 'refuse' as const, message: RESERVATION_EXPIRED };
      }
      return { kind: 'refuse' as const, message: decision.message };
    }
    await tx.marketplacePaymentProof.update({
      where: { id: latest.id },
      data: { reviewState: 'approved', lastBankStatus: 'credited' },
    });
    await tx.marketplaceReservation.update({
      where: { id: reservation.id },
      data: { status: 'payment_verified' },
    });
    await tx.marketplaceCounterPayment.create({
      data: {
        gymId: gym.id,
        reservationId: reservation.id,
        kind: 'advance',
        method: 'upi',
        amountPaise: reservation.advancePaise,
        actorUserId: ownerId,
      },
    });
    await lockProduct(tx, reservation.productId);
    const product = await tx.marketplaceProduct.findUnique({ where: { id: reservation.productId } });
    const reserved = await reservedCount(tx, reservation.productId, null, now);
    await tx.marketplaceStockMovement.create({
      data: {
        gymId: gym.id,
        productId: reservation.productId,
        branchId: reservation.branchId,
        reservationId: reservation.id,
        action: 'confirmation',
        quantityBefore: product?.quantity ?? 0,
        quantityAfter: product?.quantity ?? 0,
        reservedBefore: reserved,
        reservedAfter: reserved,
        reason: 'Reservation confirmation',
        actorUserId: ownerId,
      },
    });
    await this.audit(tx, ownerId, gym.id, 'payment_approved', 'Payment approved');
    await this.activity?.notify(tx, {
      gymId: gym.id,
      audience: 'owner',
      kind: 'payment_verified',
      entityType: 'payment',
      entityId: reservation.id,
      title: 'Payment verified',
    });
    return { kind: 'approved' };
  }

  private async recordRefusal(
    tx: Db,
    actorId: string,
    gymId: string,
    reservation: MarketplaceReservation,
    latest: MarketplacePaymentProof,
    message: string,
    now: Date,
  ): Promise<'expired' | 'recorded'> {
    if (message === PAYMENT_FAILED) {
      await tx.marketplacePaymentProof.update({
        where: { id: latest.id },
        data: { lastBankStatus: 'failed', reviewState: 'rejected', rejectionReason: 'Payment failed' },
      });
      const deadline = reservation.paymentDeadline ?? reservation.holdExpiresAt;
      if (deadline && deadline.getTime() <= now.getTime()) {
        await this.expireReservation(tx, reservation, actorId, 'Payment failed', now);
        await this.audit(tx, actorId, gymId, 'payment_rejected', 'Payment failed');
        return 'expired';
      }
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'payment_rejected' },
      });
      await this.audit(tx, actorId, gymId, 'payment_rejected', 'Payment failed');
      return 'recorded';
    }
    if (message === PAYMENT_AMOUNT_MISMATCH && reservation.status === 'payment_under_review') {
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'payment_mismatch' },
      });
      await tx.marketplacePaymentProof.update({
        where: { id: latest.id },
        data: { reviewState: 'mismatch' },
      });
      await this.audit(tx, actorId, gymId, 'payment_mismatch', PAYMENT_AMOUNT_MISMATCH);
      return 'recorded';
    }
    if (message === PAYMENT_ACCOUNT_MISMATCH && reservation.status === 'payment_under_review') {
      await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'reconciliation_required' },
      });
      await tx.marketplacePaymentProof.update({
        where: { id: latest.id },
        data: { reviewState: 'reconciliation' },
      });
      await tx.marketplaceReconciliation.create({
        data: {
          gymId,
          reservationId: reservation.id,
          expectedUpi: reservation.upiId ?? latest.paidToUpi ?? 'unspecified',
          paidToUpi: latest.paidToUpi ?? 'unspecified',
          kind: 'wrong_account',
        },
      });
      await this.audit(tx, actorId, gymId, 'payment_reconciliation_opened', PAYMENT_ACCOUNT_MISMATCH);
      return 'recorded';
    }
    if (message === PAYMENT_UTR_DUPLICATE) {
      await tx.marketplacePaymentProof.update({
        where: { id: latest.id },
        data: { duplicateUtr: true },
      });
      await this.audit(tx, actorId, gymId, 'payment_duplicate_utr', PAYMENT_UTR_DUPLICATE);
    }
    return 'recorded';
  }

  private async verificationView(reservation: MarketplaceReservation) {
    const [attempts, notes, cases, member] = await Promise.all([
      this.prisma.marketplacePaymentProof.findMany({
        where: { reservationId: reservation.id },
        orderBy: { attemptNumber: 'asc' },
      }),
      this.prisma.marketplacePaymentNote.findMany({
        where: { reservationId: reservation.id },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.marketplaceReconciliation.findMany({
        where: { reservationId: reservation.id },
        orderBy: { createdAt: 'asc' },
      }),
      reservation.memberId
        ? this.prisma.member.findUnique({ where: { id: reservation.memberId } })
        : Promise.resolve(null),
    ]);
    const latest = attempts[attempts.length - 1] ?? null;
    return {
      ...queueFields(reservation, latest, member?.fullName ?? null),
      beneficiaryName: reservation.beneficiaryName,
      upiId: reservation.upiId,
      paymentInstruction: reservation.paymentInstruction,
      comment: latest?.comment ?? null,
      payerUpi: latest?.payerUpi ?? null,
      paidAt: latest?.paidAt?.toISOString() ?? null,
      attempts: attempts.map(toAttempt),
      notes: notes.map((note) => ({
        id: note.id,
        note: note.body,
        createdAt: note.createdAt.toISOString(),
      })),
      reconciliations: cases.map((row) => ({
        id: row.id,
        expectedUpi: row.expectedUpi,
        paidToUpi: row.paidToUpi,
        status: row.status,
        kind: row.kind,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private async queueItem(reservation: MarketplaceReservation) {
    const attempts = await this.prisma.marketplacePaymentProof.findMany({
      where: { reservationId: reservation.id },
      orderBy: { attemptNumber: 'asc' },
    });
    const member = reservation.memberId
      ? await this.prisma.member.findUnique({ where: { id: reservation.memberId } })
      : null;
    return queueFields(reservation, attempts[attempts.length - 1] ?? null, member?.fullName ?? null);
  }

  private async escalate(
    tx: Db,
    reservation: MarketplaceReservation,
    actorId: string,
    now: Date,
  ): Promise<MarketplaceReservation> {
    if (
      !escalationDue(
        reservation.status,
        reservation.paymentDeadline ?? reservation.holdExpiresAt,
        reservation.paymentEscalatedAt,
        now,
      )
    ) {
      return reservation;
    }
    const updated = await tx.marketplaceReservation.update({
      where: { id: reservation.id },
      data: { paymentEscalatedAt: now },
    });
    await this.audit(tx, actorId, reservation.gymId, 'payment_verification_escalated', 'Owner has not verified the payment');
    return updated;
  }

  private async expireReservation(
    tx: Db,
    reservation: MarketplaceReservation,
    actorId: string,
    reason: string,
    now: Date,
  ): Promise<void> {
    await tx.marketplaceReservation.update({
      where: { id: reservation.id },
      data: { status: 'expired' },
    });
    const product = await tx.marketplaceProduct.findUnique({ where: { id: reservation.productId } });
    const reserved = await reservedCount(tx, reservation.productId, null, now);
    const held = reservation.quantity ?? 1;
    await tx.marketplaceStockMovement.create({
      data: {
        gymId: reservation.gymId,
        productId: reservation.productId,
        branchId: reservation.branchId,
        reservationId: reservation.id,
        action: 'cancellation',
        quantityBefore: product?.quantity ?? 0,
        quantityAfter: product?.quantity ?? 0,
        reservedBefore: reserved + held,
        reservedAfter: reserved,
        reason,
        actorUserId: actorId,
      },
    });
  }

  private async latestProof(tx: Db | PrismaService, reservationId: string): Promise<MarketplacePaymentProof | null> {
    const rows = await tx.marketplacePaymentProof.findMany({
      where: { reservationId },
      orderBy: { attemptNumber: 'desc' },
    });
    return rows[0] ?? null;
  }

  private async proofOrThrow(id: string): Promise<MarketplacePaymentProof> {
    const proof = await this.prisma.marketplacePaymentProof.findUnique({ where: { id } });
    if (!proof?.storedName || !proof.contentType) {
      throw new NotFoundException(PAYMENT_SCREENSHOT_NOT_FOUND);
    }
    return proof;
  }

  private async readProof(proof: MarketplacePaymentProof): Promise<{ bytes: Buffer; contentType: string }> {
    if (!proof.storedName || !proof.contentType) {
      throw new NotFoundException(PAYMENT_SCREENSHOT_NOT_FOUND);
    }
    return { bytes: await readPaymentProof(proof.storedName), contentType: proof.contentType };
  }

  private async ownedGym(db: Db | PrismaService, ownerId: string) {
    const gym = await db.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async requireReservation(tx: Db | PrismaService, gymId: string, reservationId: string) {
    const reservation = await tx.marketplaceReservation.findUnique({ where: { id: reservationId } });
    if (!reservation || reservation.gymId !== gymId) {
      throw new NotFoundException(RESERVATION_NOT_FOUND);
    }
    return reservation;
  }

  private async audit(tx: Db, actorId: string, gymId: string, action: string, reason: string): Promise<void> {
    await tx.marketplaceChange.create({
      data: { actorUserId: actorId, gymId, action, reason },
    });
  }
}

function canCorrect(status: string): boolean {
  return (
    status === 'payment_under_review' ||
    status === 'payment_verified' ||
    status === 'paid' ||
    status === 'ready_for_pickup' ||
    status === 'picked_up' ||
    status === 'fulfilled' ||
    status === 'reconciliation_required'
  );
}

function keepsFulfilment(status: string): boolean {
  return status === 'ready_for_pickup' || status === 'picked_up' || status === 'fulfilled';
}

function auditAction(reviewState: string): string {
  if (reviewState === 'mismatch') {
    return 'payment_mismatch';
  }
  if (reviewState === 'reconciliation') {
    return 'payment_reconciliation_opened';
  }
  if (reviewState === 'duplicate_payment') {
    return 'payment_duplicate_recorded';
  }
  return 'payment_submitted';
}

function auditReason(reviewState: string): string {
  if (reviewState === 'mismatch') {
    return PAYMENT_AMOUNT_MISMATCH;
  }
  if (reviewState === 'reconciliation') {
    return PAYMENT_ACCOUNT_MISMATCH;
  }
  if (reviewState === 'duplicate_payment') {
    return 'Duplicate payment recorded';
  }
  return 'Payment submitted for manual review';
}

function toAttempt(row: MarketplacePaymentProof) {
  return {
    id: row.id,
    attemptNumber: row.attemptNumber,
    amountPaise: row.amountPaise,
    utr: row.utr,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    payerUpi: row.payerUpi,
    paidToUpi: row.paidToUpi,
    comment: row.comment,
    reviewState: row.reviewState,
    rejectionReason: row.rejectionReason,
    duplicateUtr: row.duplicateUtr,
    duplicateScreenshot: row.duplicateScreenshot,
    utrMissing: row.utr === null,
    screenshotAvailable: row.storedName !== null,
    lastBankStatus: row.lastBankStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

function queueFields(
  reservation: MarketplaceReservation,
  latest: MarketplacePaymentProof | null,
  memberName: string | null,
) {
  const expectedPaise = reservation.advancePaise;
  const reportedPaise = latest?.amountPaise ?? null;
  return {
    reservationId: reservation.id,
    reservationNumber: reservation.reservationNumber,
    memberId: reservation.memberId,
    memberName,
    productId: reservation.productId,
    productName: reservation.productName,
    status: reservation.status,
    reviewState: latest?.reviewState ?? null,
    expectedPaise,
    reportedPaise,
    amountMatches: reportedPaise !== null && reportedPaise === expectedPaise,
    utr: latest?.utr ?? null,
    utrMissing: latest !== null && latest.utr === null,
    paidToUpi: latest?.paidToUpi ?? null,
    duplicateUtr: latest?.duplicateUtr ?? false,
    duplicateScreenshot: latest?.duplicateScreenshot ?? false,
    lastBankStatus: latest?.lastBankStatus ?? null,
    screenshotAvailable: latest?.storedName != null,
    escalated: reservation.paymentEscalatedAt !== null,
    submittedAt: latest?.createdAt.toISOString() ?? null,
  };
}

export function assertPaymentServicePresent(
  payments: MarketplacePaymentService | undefined,
): MarketplacePaymentService {
  if (!payments) {
    throw new ConflictException(PAYMENT_DETAILS_INVALID);
  }
  return payments;
}
