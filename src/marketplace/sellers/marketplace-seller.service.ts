import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Gym, MarketplaceSellerProfile } from '@prisma/client';
import { MarketplacePaymentService } from '../payments/marketplace-payment.service.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { GYM_NOT_FOUND, parseId } from '../marketplace-rules.js';
import {
  PROFILE_INCOMPLETE,
  PROFILE_NOT_ACTIVE,
  QR_INVALID,
  QR_MISMATCH,
  QR_MUST_BE_TESTED,
  QR_REQUIRED,
  SELLER_NOT_AUTHORIZED,
  UPI_GUIDANCE,
  inspectQr,
  parseQrTest,
  parseSellerFields,
  paymentFieldsChanged,
  qrTestAccepted,
  type QrInspection,
} from './marketplace-seller.js';
import {
  readPaymentProof,
  readQrImage,
  sellerImage,
  writeQrImage,
  type SellerImageFile,
} from './marketplace-seller-files.js';

type Db = Prisma.TransactionClient;

@Injectable()
export class MarketplaceSellerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments?: MarketplacePaymentService,
  ) {}

  async get(ownerId: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const profile = await this.prisma.marketplaceSellerProfile.findUnique({
      where: { gymId: gym.id },
    });
    return toView(gym, profile);
  }

  async save(ownerId: string, body: object) {
    const values = parseSellerFields(body);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const existing = await tx.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
      this.requireAuthorization(gym, existing, values.authorize);
      const paymentChanged = existing ? paymentFieldsChanged(existing, values) : true;
      const status = nextStatus(existing?.status, paymentChanged);
      const data = {
        ...fieldsOf(values),
        status,
        authorizedOwnerId: gym.ownerId,
        ...(paymentChanged
          ? { qrTestedAt: null, qrTestResult: null, qrMismatchConfirmed: false }
          : {}),
      };
      const profile = existing
        ? await tx.marketplaceSellerProfile.update({ where: { gymId: gym.id }, data })
        : await tx.marketplaceSellerProfile.create({
            data: { gymId: gym.id, ...data, qrStoredName: null },
          });
      await this.record(tx, ownerId, gym.id, 'seller_profile_saved', values.upiId);
      return toView(gym, profile);
    });
  }

  async saveQr(ownerId: string, file: SellerImageFile | undefined, authorize: boolean) {
    const image = sellerImage(file);
    if (!image) {
      throw new ConflictException(QR_INVALID);
    }
    const storedName = await writeQrImage(image.extension, file!.buffer);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const existing = await tx.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
      if (!existing) {
        throw new ConflictException(PROFILE_INCOMPLETE);
      }
      this.requireAuthorization(gym, existing, authorize);
      const profile = await tx.marketplaceSellerProfile.update({
        where: { gymId: gym.id },
        data: {
          qrStoredName: storedName,
          qrTestedAt: null,
          qrTestResult: null,
          qrMismatchConfirmed: false,
          status: existing.status === 'disabled' ? 'disabled' : 'pending_setup',
          authorizedOwnerId: authorize ? gym.ownerId : existing.authorizedOwnerId,
        },
      });
      await this.record(tx, ownerId, gym.id, 'seller_qr_uploaded', existing.upiId);
      return toView(gym, profile);
    });
  }

  async testQr(ownerId: string, body: object) {
    const test = parseQrTest(body);
    const gym = await this.owned(this.prisma, ownerId);
    const existing = await this.prisma.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
    if (!existing) {
      throw new ConflictException(PROFILE_INCOMPLETE);
    }
    this.requireAuthorization(gym, existing, test.authorize);
    if (!existing.qrStoredName) {
      throw new ConflictException(QR_REQUIRED);
    }
    const bytes = await readQrImage(existing.qrStoredName);
    const result = inspectQr(bytes, existing.upiId);
    if (!qrTestAccepted(result, test.confirmQrMismatch)) {
      throw new ConflictException(QR_MISMATCH);
    }
    const profile = await this.prisma.marketplaceSellerProfile.update({
      where: { gymId: gym.id },
      data: {
        qrTestedAt: new Date(),
        qrTestResult: result,
        qrMismatchConfirmed: result === 'mismatch',
        authorizedOwnerId: test.authorize ? gym.ownerId : existing.authorizedOwnerId,
      },
    });
    await this.prisma.marketplaceChange.create({
      data: {
        actorUserId: ownerId,
        gymId: gym.id,
        action: 'seller_qr_tested',
        reason: result,
      },
    });
    return { ...toView(gym, profile), qrTestResult: result satisfies QrInspection };
  }

  async activate(ownerId: string, body: object) {
    const authorize = authorizeFlag(body);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const existing = await tx.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
      if (!existing) {
        throw new ConflictException(PROFILE_INCOMPLETE);
      }
      this.requireAuthorization(gym, existing, authorize);
      assertReady(existing);
      const profile = await tx.marketplaceSellerProfile.update({
        where: { gymId: gym.id },
        data: {
          status: 'active',
          authorizedOwnerId: gym.ownerId,
        },
      });
      await this.record(tx, ownerId, gym.id, 'seller_profile_activated', existing.upiId);
      return toView(gym, profile);
    });
  }

  async disable(ownerId: string, body: object) {
    const authorize = authorizeFlag(body);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const existing = await tx.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
      if (!existing || existing.status !== 'active') {
        throw new ConflictException(PROFILE_NOT_ACTIVE);
      }
      this.requireAuthorization(gym, existing, authorize);
      const profile = await tx.marketplaceSellerProfile.update({
        where: { gymId: gym.id },
        data: { status: 'disabled', authorizedOwnerId: authorize ? gym.ownerId : existing.authorizedOwnerId },
      });
      await this.record(tx, ownerId, gym.id, 'seller_profile_disabled', existing.upiId);
      return toView(gym, profile);
    });
  }

  async qrFile(ownerId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const gym = await this.owned(this.prisma, ownerId);
    const profile = await this.prisma.marketplaceSellerProfile.findUnique({ where: { gymId: gym.id } });
    if (!profile?.qrStoredName) {
      throw new NotFoundException(QR_REQUIRED);
    }
    return { bytes: await readQrImage(profile.qrStoredName), contentType: contentTypeOf(profile.qrStoredName) };
  }

  async reservationQr(ownerId: string, reservationId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const id = parseId(reservationId);
    const gym = await this.owned(this.prisma, ownerId);
    const reservation = await this.prisma.marketplaceReservation.findUnique({ where: { id } });
    if (!reservation || reservation.gymId !== gym.id || !reservation.qrStoredName) {
      throw new NotFoundException(QR_REQUIRED);
    }
    return {
      bytes: await readQrImage(reservation.qrStoredName),
      contentType: contentTypeOf(reservation.qrStoredName),
    };
  }

  async addProof(ownerId: string, reservationId: string, body: object, file?: SellerImageFile) {
    if (!this.payments) {
      throw new ConflictException('Payment details are not valid');
    }
    return this.payments.submitPayment(ownerId, reservationId, body, file);
  }

  async proofs(ownerId: string, reservationId: string) {
    const id = parseId(reservationId);
    const gym = await this.owned(this.prisma, ownerId);
    const reservation = await this.prisma.marketplaceReservation.findUnique({ where: { id } });
    if (!reservation || reservation.gymId !== gym.id) {
      throw new NotFoundException('Marketplace reservation was not found');
    }
    const rows = await this.prisma.marketplacePaymentProof.findMany({
      where: { reservationId },
      orderBy: { createdAt: 'asc' },
    });
    return {
      proofs: rows.map((row) => ({
        id: row.id,
        reservationId: row.reservationId,
        contentType: row.contentType,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async proofFile(ownerId: string, proofId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const id = parseId(proofId);
    const gym = await this.owned(this.prisma, ownerId);
    const proof = await this.prisma.marketplacePaymentProof.findUnique({ where: { id } });
    if (!proof || proof.gymId !== gym.id || !proof.storedName || !proof.contentType) {
      throw new NotFoundException('Payment screenshot was not found');
    }
    await this.prisma.marketplaceChange.create({
      data: {
        actorUserId: ownerId,
        gymId: gym.id,
        action: 'payment_proof_read',
        reason: 'Payment proof read',
        entityType: 'payment',
        entityId: proof.id,
      },
    });
    return { bytes: await readPaymentProof(proof.storedName), contentType: proof.contentType };
  }

  async reconciliations(ownerId: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceReconciliation.findMany({
      where: { gymId: gym.id },
      orderBy: { createdAt: 'desc' },
    });
    return {
      cases: rows.map((row) => ({
        id: row.id,
        reservationId: row.reservationId,
        expectedUpi: row.expectedUpi,
        paidToUpi: row.paidToUpi,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private requireAuthorization(
    gym: Gym,
    profile: MarketplaceSellerProfile | null,
    authorize: boolean,
  ): void {
    if (profile && profile.authorizedOwnerId !== gym.ownerId && !authorize) {
      throw new ConflictException(SELLER_NOT_AUTHORIZED);
    }
  }

  private async owned(db: Db | PrismaService, ownerId: string): Promise<Gym> {
    const gym = await db.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async record(tx: Db, actorId: string, gymId: string, action: string, reason: string): Promise<void> {
    await tx.marketplaceChange.create({
      data: { actorUserId: actorId, gymId, action, reason },
    });
  }
}

function nextStatus(
  current: MarketplaceSellerProfile['status'] | undefined,
  paymentChanged: boolean,
): MarketplaceSellerProfile['status'] {
  if (!current || (paymentChanged && current === 'active')) {
    return 'pending_setup';
  }
  return current;
}

function fieldsOf(values: ReturnType<typeof parseSellerFields>) {
  return {
    sellerDisplayName: values.sellerDisplayName,
    businessName: values.businessName,
    contactNumber: values.contactNumber,
    address: values.address,
    upiId: values.upiId,
    beneficiaryName: values.beneficiaryName,
    paymentInstruction: values.paymentInstruction,
    pickupLocation: values.pickupLocation,
    pickupTiming: values.pickupTiming,
    returnPolicy: values.returnPolicy,
    grievanceContact: values.grievanceContact,
    fssaiLicense: values.fssaiLicense,
  };
}

function assertReady(profile: MarketplaceSellerProfile): void {
  if (!profile.qrStoredName) {
    throw new ConflictException(QR_REQUIRED);
  }
  if (!profile.qrTestedAt) {
    throw new ConflictException(QR_MUST_BE_TESTED);
  }
  if (profile.qrTestResult === 'mismatch' && !profile.qrMismatchConfirmed) {
    throw new ConflictException(QR_MISMATCH);
  }
}

function authorizeFlag(body: object): boolean {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return false;
  }
  return (body as Record<string, unknown>).authorize === true;
}

function toView(gym: Gym, profile: MarketplaceSellerProfile | null) {
  if (!profile) {
    return {
      gymId: gym.id,
      status: 'not_configured' as const,
      guidance: UPI_GUIDANCE,
      upiReservationsEnabled: false,
      authorizationRequired: false,
      qrUploaded: false,
      qrTested: false,
      qrTestResult: null,
      qrMismatchConfirmed: false,
    };
  }
  return {
    gymId: gym.id,
    status: profile.status,
    guidance: UPI_GUIDANCE,
    upiReservationsEnabled: profile.status === 'active',
    authorizationRequired: profile.authorizedOwnerId !== gym.ownerId,
    sellerDisplayName: profile.sellerDisplayName,
    businessName: profile.businessName,
    contactNumber: profile.contactNumber,
    address: profile.address,
    upiId: profile.upiId,
    beneficiaryName: profile.beneficiaryName,
    paymentInstruction: profile.paymentInstruction,
    pickupLocation: profile.pickupLocation,
    pickupTiming: profile.pickupTiming,
    returnPolicy: profile.returnPolicy,
    grievanceContact: profile.grievanceContact,
    fssaiLicense: profile.fssaiLicense ?? null,
    qrUploaded: profile.qrStoredName !== null,
    qrTested: profile.qrTestedAt !== null,
    qrTestResult: profile.qrTestResult,
    qrMismatchConfirmed: profile.qrMismatchConfirmed,
  };
}

function contentTypeOf(storedName: string): string {
  if (storedName.endsWith('.png')) {
    return 'image/png';
  }
  if (storedName.endsWith('.webp')) {
    return 'image/webp';
  }
  return 'image/jpeg';
}
