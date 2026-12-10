import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MarketplaceProductRequest, MarketplaceReservation } from '@prisma/client';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { lockProduct, lockReservation, reservedCount } from '../inventory/marketplace-inventory.service.js';
import { MEMBER_NOT_FOUND, memberCanReserve } from '../reservations/marketplace-reservation.js';
import { MarketplaceService } from '../marketplace.service.js';
import { MarketplaceActivityService } from '../reporting/marketplace-activity.service.js';
import { complaintClocks } from '../compliance/marketplace-compliance.js';
import {
  GYM_NOT_FOUND,
  parseId,
  PRODUCT_NOT_FOUND,
  RESERVATION_NOT_CANCELLABLE,
  RESERVATION_NOT_FOUND,
} from '../marketplace-rules.js';
import {
  paymentProofImage,
  readMarketplaceImage,
  writeMarketplaceImage,
  type SellerImageFile,
} from '../sellers/marketplace-seller-files.js';
import { join } from 'node:path';
import {
  cancellationTransition,
  CANCELLABLE_RESERVATIONS,
  complaintTransition,
  escalationDue,
  imageSlotAvailable,
  OPEN_CANCELLATION,
  OPEN_REQUESTS,
  optionalSupportReason,
  parseCancellation,
  parseComplaint,
  parseProductRequest,
  parseSupportNote,
  REFUND_AMOUNT_INVALID,
  REFUND_METHODS,
  refundTransition,
  REQUEST_STATUS_INVALID,
  requestTransition,
  SUPPORT_DETAILS_INVALID,
  SUPPORT_IMAGE_INVALID,
  supportNumber,
  supportReason,
  TOO_MANY_IMAGES,
} from './marketplace-support.js';

const REQUEST_IMAGES = join(process.cwd(), 'storage', 'marketplace-request-images');
const COMPLAINT_IMAGES = join(process.cwd(), 'storage', 'marketplace-complaint-images');
const REFUND_IMAGES = join(process.cwd(), 'storage', 'marketplace-refund-proofs');
const OPEN_CANCELLATION_STATUSES = ['requested', 'in_review', 'approved'];
const REQUEST_ATTENTION = ['submitted', 'in_review'];
const CANCELLATION_ATTENTION = ['requested', 'in_review'];
const COMPLAINT_ATTENTION = ['submitted', 'investigating'];
const VERIFIED_RESERVATIONS = new Set(['paid', 'payment_verified', 'ready_for_pickup']);

type Db = Prisma.TransactionClient;

@Injectable()
export class MarketplaceSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly marketplace?: MarketplaceService,
    private readonly activity?: MarketplaceActivityService,
  ) {}

  async listRequests(ownerId: string, status?: string, member?: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceProductRequest.findMany({
      where: { gymId: gym.id, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
    });
    const members = await this.prisma.member.findMany({ where: { gymId: gym.id } });
    const visible = rows.filter((row) => !member || memberMatches(members, row.memberId, member));
    const requests = [];
    for (const row of visible) {
      const current = await this.touchRequest(row, ownerId);
      requests.push(this.requestSummary(current, members));
    }
    return { requests };
  }

  async createRequest(ownerId: string, body: object) {
    const input = parseProductRequest(body, parseId);
    const gym = await this.owned(this.prisma, ownerId);
    const member = await this.prisma.member.findUnique({ where: { id: input.memberId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    memberCanReserve(member, gym.id);
    const duplicates = await this.prisma.marketplaceProductRequest.findMany({
      where: { gymId: gym.id, memberId: input.memberId, productNameKey: input.productNameKey, status: { in: [...OPEN_REQUESTS] } },
    });
    const created = await this.prisma.marketplaceProductRequest.create({
      data: { ...input, gymId: gym.id, requestNumber: supportNumber('PRQ'), status: 'submitted' },
    });
    await this.audit(ownerId, gym.id, 'product_request_submitted', created.requestNumber);
    await this.activity?.notify(this.prisma, {
      gymId: gym.id,
      audience: 'owner',
      kind: 'product_request',
      entityType: 'product_request',
      entityId: created.id,
      title: 'New product request',
    });
    return { ...this.requestSummary(created, [member]), possibleDuplicateRequestIds: duplicates.map((row) => row.id) };
  }

  async request(ownerId: string, requestId: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const row = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    const current = await this.touchRequest(row, ownerId);
    const [images, notes, member] = await Promise.all([
      this.prisma.marketplaceProductRequestImage.findMany({ where: { requestId: current.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.marketplaceProductRequestNote.findMany({ where: { requestId: current.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.member.findUnique({ where: { id: current.memberId } }),
    ]);
    return {
      ...this.requestSummary(current, member ? [member] : []),
      description: current.description,
      categoryLabel: current.categoryLabel,
      variantLabel: current.variantLabel,
      budgetPaise: current.budgetPaise,
      note: current.note,
      productId: current.productId,
      duplicateOfId: current.duplicateOfId,
      flagged: current.flaggedAt !== null,
      flagReason: current.flagReason,
      images: images.map((image) => ({ id: image.id, contentType: image.contentType, sizeBytes: image.sizeBytes, createdAt: image.createdAt.toISOString() })),
      notes: notes.map((note) => ({ id: note.id, note: note.body, createdAt: note.createdAt.toISOString() })),
    };
  }

  async setRequestStatus(ownerId: string, requestId: string, body: object) {
    const record = body as { status?: unknown; duplicateOfId?: unknown };
    const status = record.status;
    if (typeof status !== 'string') {
      throw new BadRequestException(SUPPORT_DETAILS_INVALID);
    }
    const reason = optionalSupportReason(body);
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    requestTransition(current.status, status, reason);
    let duplicateOfId: string | null = null;
    const duplicateRaw = record.duplicateOfId;
    if (duplicateRaw !== undefined && duplicateRaw !== null && duplicateRaw !== '') {
      duplicateOfId = parseId(duplicateRaw);
      if (duplicateOfId === current.id) {
        throw new BadRequestException(SUPPORT_DETAILS_INVALID);
      }
      await this.requireRequest(this.prisma, gym.id, duplicateOfId);
    }
    await this.prisma.marketplaceProductRequest.update({
      where: { id: current.id },
      data: { status, ...(duplicateOfId ? { duplicateOfId } : {}) },
    });
    await this.audit(ownerId, gym.id, 'product_request_status', reason ?? status);
    return this.request(ownerId, current.id);
  }

  async addRequestNote(ownerId: string, requestId: string, body: object) {
    const note = parseSupportNote(body);
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    await this.prisma.marketplaceProductRequestNote.create({
      data: { requestId: current.id, gymId: gym.id, actorUserId: ownerId, body: note },
    });
    return this.request(ownerId, current.id);
  }

  async flagRequest(ownerId: string, requestId: string, body: object) {
    const reason = supportReason(body);
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    await this.prisma.marketplaceProductRequest.update({
      where: { id: current.id },
      data: { flaggedAt: new Date(), flagReason: reason },
    });
    await this.audit(ownerId, gym.id, 'product_request_flagged', reason);
    return this.request(ownerId, current.id);
  }

  async addRequestImage(ownerId: string, requestId: string, file: SellerImageFile | undefined) {
    const image = paymentProofImage(file);
    if (!file || !image) {
      throw new BadRequestException(SUPPORT_IMAGE_INVALID);
    }
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    const count = await this.prisma.marketplaceProductRequestImage.count({ where: { requestId: current.id } });
    if (!imageSlotAvailable(count)) {
      throw new ConflictException(TOO_MANY_IMAGES);
    }
    const storedName = await writeMarketplaceImage(REQUEST_IMAGES, image.extension, file.buffer);
    await this.prisma.marketplaceProductRequestImage.create({
      data: { requestId: current.id, gymId: gym.id, storedName, contentType: image.contentType, sizeBytes: file.size },
    });
    return this.request(ownerId, current.id);
  }

  async requestImage(ownerId: string, requestId: string, imageId: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const image = await this.prisma.marketplaceProductRequestImage.findUnique({ where: { id: parseId(imageId) } });
    if (!image || image.gymId !== gym.id || image.requestId !== parseId(requestId)) {
      throw new NotFoundException(SUPPORT_IMAGE_INVALID);
    }
    await this.prisma.marketplaceChange.create({
      data: {
        actorUserId: ownerId,
        gymId: gym.id,
        action: 'request_image_read',
        reason: 'Product request image read',
        entityType: 'product_request',
        entityId: image.id,
      },
    });
    return { bytes: await readMarketplaceImage(REQUEST_IMAGES, image.storedName), contentType: image.contentType };
  }

  async linkProduct(ownerId: string, requestId: string, body: object) {
    const productId = parseId((body as { productId?: unknown }).productId);
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.requireRequest(this.prisma, gym.id, parseId(requestId));
    const product = await this.prisma.marketplaceProduct.findUnique({ where: { id: productId } });
    if (!product || product.gymId !== gym.id) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    if (current.productId && current.productId !== product.id) {
      throw new ConflictException(REQUEST_STATUS_INVALID);
    }
    const nextStatus = current.status === 'product_available' ? current.status : 'product_available';
    if (current.status !== 'product_available') {
      requestTransition(current.status, 'product_available', null);
    }
    await this.prisma.marketplaceProductRequest.update({
      where: { id: current.id },
      data: { productId: product.id, status: nextStatus },
    });
    await this.audit(ownerId, gym.id, 'product_request_linked', product.id);
    return this.request(ownerId, current.id);
  }

  async createProductFromRequest(ownerId: string, requestId: string, body: object) {
    if (!this.marketplace) {
      throw new ConflictException(SUPPORT_DETAILS_INVALID);
    }
    const product = await this.marketplace.createProduct(ownerId, body);
    return this.linkProduct(ownerId, requestId, { productId: product.id });
  }

  async listCancellations(ownerId: string, status?: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceCancellation.findMany({
      where: { gymId: gym.id, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { refund: true },
    });
    const cancellations = [];
    for (const row of rows) {
      cancellations.push(this.cancellationView(await this.touchCancellation(row, ownerId)));
    }
    return { cancellations };
  }

  async createCancellation(ownerId: string, body: object) {
    const input = parseCancellation(body);
    const reservationId = parseId(input.reservationId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, reservationId));
      if (!CANCELLABLE_RESERVATIONS.has(reservation.status)) {
        throw new ConflictException(RESERVATION_NOT_CANCELLABLE);
      }
      const open = await tx.marketplaceCancellation.findFirst({
        where: { reservationId: reservation.id, status: { in: OPEN_CANCELLATION_STATUSES } },
      });
      if (open) {
        throw new ConflictException(OPEN_CANCELLATION);
      }
      const created = await tx.marketplaceCancellation.create({
        data: {
          gymId: gym.id,
          reservationId: reservation.id,
          memberId: reservation.memberId,
          requestNumber: supportNumber('CAN'),
          reason: input.reason,
          note: input.note,
          status: 'requested',
          actorUserId: ownerId,
        },
      });
      await tx.marketplaceChange.create({
        data: { actorUserId: ownerId, gymId: gym.id, action: 'cancellation_requested', reason: input.reason },
      });
      await this.activity?.notify(tx, {
        gymId: gym.id,
        audience: 'owner',
        kind: 'cancellation_requested',
        entityType: 'reservation',
        entityId: reservation.id,
        title: 'Cancellation requested',
      });
      return { id: created.id, requestNumber: created.requestNumber, status: created.status, reservationId: reservation.id };
    });
  }

  async setCancellationStatus(ownerId: string, cancellationId: string, body: object) {
    const record = body as { status?: unknown };
    const status = record.status;
    if (status !== 'in_review' && status !== 'approved' && status !== 'rejected') {
      throw new BadRequestException(SUPPORT_DETAILS_INVALID);
    }
    const reason = optionalSupportReason(body);
    const id = parseId(cancellationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const found = await tx.marketplaceCancellation.findUnique({ where: { id } });
      if (!found || found.gymId !== gym.id) {
        throw new NotFoundException('Cancellation was not found');
      }
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, found.reservationId));
      const current = (await tx.marketplaceCancellation.findUnique({ where: { id } })) ?? found;
      cancellationTransition(current.status, status, reason);
      if (status === 'approved' && !CANCELLABLE_RESERVATIONS.has(reservation.status)) {
        throw new ConflictException(RESERVATION_NOT_CANCELLABLE);
      }
      await tx.marketplaceCancellation.update({ where: { id: current.id }, data: { status } });
      if (status === 'approved') {
        const received = await this.received(tx, reservation);
        await tx.marketplaceReservation.update({ where: { id: reservation.id }, data: { status: 'cancelled' } });
        await this.release(tx, reservation, ownerId, reason ?? current.reason);
        if (received.totalPaise > 0) {
          await tx.marketplaceRefund.create({
            data: {
              gymId: gym.id,
              cancellationId: current.id,
              reservationId: reservation.id,
              advancePaise: received.advancePaise,
              amountPaise: received.totalPaise,
              status: 'requested',
            },
          });
          await this.activity?.notify(tx, {
            gymId: gym.id,
            audience: 'owner',
            kind: 'refund_pending',
            entityType: 'refund',
            entityId: current.id,
            title: 'Refund pending',
          });
        }
      }
      await tx.marketplaceChange.create({
        data: { actorUserId: ownerId, gymId: gym.id, action: 'cancellation_status', reason: reason ?? status },
      });
    });
    return this.cancellation(ownerId, id);
  }

  async setRefundStatus(ownerId: string, cancellationId: string, body: object) {
    const record = asStatus(body);
    const id = parseId(cancellationId);
    await this.prisma.$transaction(async (tx) => {
      const gym = await this.owned(tx, ownerId);
      const found = await tx.marketplaceCancellation.findUnique({ where: { id } });
      if (!found || found.gymId !== gym.id) {
        throw new NotFoundException('Refund was not found');
      }
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, found.reservationId));
      const current = await tx.marketplaceCancellation.findUnique({ where: { id }, include: { refund: true } });
      if (!current?.refund) {
        throw new NotFoundException('Refund was not found');
      }
      const maxPaise = current.refund.advancePaise + (await this.balancePaise(tx, reservation.id));
      const amountPaise = record.amountPaise ?? current.refund.amountPaise;
      const method = record.method ?? current.refund.method;
      const transactionReference = record.transactionReference ?? current.refund.transactionReference;
      const refundedAt = record.refundedAt ? new Date(record.refundedAt) : current.refund.refundedAt;
      refundTransition({
        from: current.refund.status,
        to: record.status,
        confirmTransfer: record.confirmTransfer === true,
        amountPaise,
        maxPaise,
        method,
        transactionReference,
        refundedAt,
      });
      if (record.status === 'rejected' || record.status === 'failed') {
        supportReason(body);
      }
      await tx.marketplaceRefund.update({
        where: { id: current.refund.id },
        data: {
          status: record.status,
          amountPaise,
          method,
          transactionReference,
          refundedAt: record.status === 'refunded' ? refundedAt : current.refund.refundedAt,
          note: record.note ?? current.refund.note,
        },
      });
      await tx.marketplaceChange.create({
        data: { actorUserId: ownerId, gymId: gym.id, action: 'refund_status', reason: record.status },
      });
    });
    return this.cancellation(ownerId, id);
  }

  async addRefundImage(ownerId: string, cancellationId: string, file: SellerImageFile | undefined) {
    const image = paymentProofImage(file);
    if (!file || !image) {
      throw new BadRequestException(SUPPORT_IMAGE_INVALID);
    }
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.prisma.marketplaceCancellation.findUnique({
      where: { id: parseId(cancellationId) },
      include: { refund: true },
    });
    if (!current || current.gymId !== gym.id || !current.refund) {
      throw new NotFoundException('Refund was not found');
    }
    if (current.refund.status === 'refunded' || current.refund.status === 'rejected') {
      throw new ConflictException(REFUND_AMOUNT_INVALID);
    }
    const storedName = await writeMarketplaceImage(REFUND_IMAGES, image.extension, file.buffer);
    await this.prisma.marketplaceRefund.update({
      where: { id: current.refund.id },
      data: { storedName, contentType: image.contentType, sizeBytes: file.size },
    });
    return this.cancellation(ownerId, current.id);
  }

  async listComplaints(ownerId: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceComplaint.findMany({ where: { gymId: gym.id }, orderBy: { createdAt: 'desc' } });
    const complaints = [];
    for (const row of rows) {
      complaints.push(this.complaintSummary(await this.touchComplaint(row, ownerId)));
    }
    return { complaints };
  }

  async createComplaint(ownerId: string, body: object) {
    const input = parseComplaint(body, parseId);
    const gym = await this.owned(this.prisma, ownerId);
    const member = await this.prisma.member.findUnique({ where: { id: input.memberId } });
    if (!member || member.gymId !== gym.id) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    if (input.reservationId) {
      const reservation = await this.requireReservation(this.prisma, gym.id, input.reservationId);
      if (reservation.memberId && reservation.memberId !== member.id) {
        throw new ConflictException(SUPPORT_DETAILS_INVALID);
      }
    }
    const created = await this.prisma.marketplaceComplaint.create({
      data: {
        gymId: gym.id,
        memberId: member.id,
        reservationId: input.reservationId,
        ticketNumber: supportNumber('CMP'),
        category: input.category,
        description: input.description,
        assignedUserId: gym.ownerId,
        ...complaintClocks(new Date()),
      },
    });
    await this.audit(ownerId, gym.id, 'complaint_submitted', created.ticketNumber);
    await this.activity?.notify(this.prisma, {
      gymId: gym.id,
      audience: 'owner',
      kind: 'complaint',
      entityType: 'complaint',
      entityId: created.id,
      title: 'New complaint',
    });
    await this.activity?.notify(this.prisma, {
      gymId: gym.id,
      audience: 'super_admin',
      kind: 'complaint',
      entityType: 'complaint',
      entityId: created.id,
      title: 'New marketplace complaint',
    });
    return this.complaintSummary(created);
  }

  async adminComplaints() {
    const rows = await this.prisma.marketplaceComplaint.findMany({ orderBy: { createdAt: 'desc' } });
    const complaints = [];
    for (const row of rows) {
      complaints.push(this.complaintSummary(await this.touchComplaint(row, row.assignedUserId)));
    }
    return { complaints };
  }

  async setComplaintStatus(actorId: string, complaintId: string, body: object) {
    const record = body as { status?: unknown; resolution?: unknown };
    if (typeof record.status !== 'string') {
      throw new BadRequestException(SUPPORT_DETAILS_INVALID);
    }
    const resolution = typeof record.resolution === 'string' ? record.resolution.trim() : null;
    const current = await this.prisma.marketplaceComplaint.findUnique({ where: { id: parseId(complaintId) } });
    if (!current) {
      throw new NotFoundException('Complaint was not found');
    }
    complaintTransition(current.status, record.status, resolution);
    const updated = await this.prisma.marketplaceComplaint.update({
      where: { id: current.id },
      data: {
        status: record.status,
        ...(record.status === 'resolved' ? { resolution } : {}),
        ...(!current.acknowledgedAt && record.status !== 'submitted' ? { acknowledgedAt: new Date() } : {}),
      },
    });
    await this.audit(actorId, current.gymId, 'complaint_status', record.status);
    return this.complaintSummary(updated);
  }

  async addComplaintNote(actorId: string, complaintId: string, body: object, ownerScoped: boolean) {
    const note = parseSupportNote(body);
    const current = await this.prisma.marketplaceComplaint.findUnique({ where: { id: parseId(complaintId) } });
    if (!current) {
      throw new NotFoundException('Complaint was not found');
    }
    if (ownerScoped) {
      const gym = await this.owned(this.prisma, actorId);
      if (current.gymId !== gym.id) {
        throw new NotFoundException('Complaint was not found');
      }
    }
    await this.prisma.marketplaceComplaintNote.create({
      data: { complaintId: current.id, gymId: current.gymId, actorUserId: actorId, body: note },
    });
    if (!current.acknowledgedAt) {
      await this.prisma.marketplaceComplaint.update({
        where: { id: current.id },
        data: { acknowledgedAt: new Date() },
      });
    }
    return this.complaintSummary(current);
  }

  async addComplaintImage(ownerId: string, complaintId: string, file: SellerImageFile | undefined) {
    const image = paymentProofImage(file);
    if (!file || !image) {
      throw new BadRequestException(SUPPORT_IMAGE_INVALID);
    }
    const gym = await this.owned(this.prisma, ownerId);
    const current = await this.prisma.marketplaceComplaint.findUnique({ where: { id: parseId(complaintId) } });
    if (!current || current.gymId !== gym.id) {
      throw new NotFoundException('Complaint was not found');
    }
    const count = await this.prisma.marketplaceComplaintImage.count({ where: { complaintId: current.id } });
    if (!imageSlotAvailable(count)) {
      throw new ConflictException(TOO_MANY_IMAGES);
    }
    const storedName = await writeMarketplaceImage(COMPLAINT_IMAGES, image.extension, file.buffer);
    await this.prisma.marketplaceComplaintImage.create({
      data: { complaintId: current.id, gymId: gym.id, storedName, contentType: image.contentType, sizeBytes: file.size },
    });
    return this.complaintSummary(current);
  }

  private async cancellation(ownerId: string, id: string) {
    const gym = await this.owned(this.prisma, ownerId);
    const row = await this.prisma.marketplaceCancellation.findUnique({ where: { id }, include: { refund: true } });
    if (!row || row.gymId !== gym.id) {
      throw new NotFoundException('Cancellation was not found');
    }
    return this.cancellationView(row);
  }

  private cancellationView(row: {
    id: string;
    requestNumber: string;
    reservationId: string;
    memberId: string | null;
    reason: string;
    note: string | null;
    status: string;
    escalatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    refund: null | {
      id: string;
      advancePaise: number;
      amountPaise: number;
      method: string | null;
      transactionReference: string | null;
      refundedAt: Date | null;
      note: string | null;
      status: string;
      storedName: string | null;
      createdAt: Date;
    };
  }) {
    return {
      id: row.id,
      requestNumber: row.requestNumber,
      reservationId: row.reservationId,
      memberId: row.memberId,
      reason: row.reason,
      note: row.note,
      status: row.status,
      escalated: row.escalatedAt !== null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      refund: row.refund
        ? {
            id: row.refund.id,
            advancePaise: row.refund.advancePaise,
            amountPaise: row.refund.amountPaise,
            method: row.refund.method,
            transactionReference: row.refund.transactionReference,
            refundedAt: row.refund.refundedAt?.toISOString() ?? null,
            note: row.refund.note,
            status: row.refund.status,
            screenshotAvailable: row.refund.storedName !== null,
            createdAt: row.refund.createdAt.toISOString(),
          }
        : null,
    };
  }

  private requestSummary(row: MarketplaceProductRequest, members: readonly { id: string; fullName: string }[]) {
    return {
      id: row.id,
      requestNumber: row.requestNumber,
      memberId: row.memberId,
      memberName: members.find((member) => member.id === row.memberId)?.fullName ?? null,
      productName: row.productName,
      brand: row.brand,
      quantity: row.quantity,
      status: row.status,
      escalated: row.escalatedAt !== null,
      flagged: row.flaggedAt !== null,
      productId: row.productId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private complaintSummary(row: {
    id: string;
    gymId: string;
    ticketNumber: string;
    memberId: string;
    reservationId: string | null;
    category: string;
    description: string;
    status: string;
    assignedUserId: string;
    resolution: string | null;
    escalatedAt: Date | null;
    acknowledgedAt?: Date | null;
    acknowledgementDueAt?: Date | null;
    resolutionDueAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    const now = Date.now();
    return {
      id: row.id,
      gymId: row.gymId,
      ticketNumber: row.ticketNumber,
      memberId: row.memberId,
      reservationId: row.reservationId,
      category: row.category,
      description: row.description,
      status: row.status,
      assignedUserId: row.assignedUserId,
      resolution: row.resolution,
      escalated: row.escalatedAt !== null,
      acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
      acknowledgementDueAt: row.acknowledgementDueAt?.toISOString() ?? null,
      resolutionDueAt: row.resolutionDueAt?.toISOString() ?? null,
      acknowledgementOverdue: Boolean(row.acknowledgementDueAt && !row.acknowledgedAt && row.acknowledgementDueAt.getTime() < now),
      resolutionOverdue: Boolean(
        row.resolutionDueAt && row.status !== 'resolved' && row.status !== 'closed' && row.resolutionDueAt.getTime() < now,
      ),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async touchRequest(row: MarketplaceProductRequest, actorId: string) {
    if (!escalationDue(row.status, row.updatedAt, row.escalatedAt, new Date(), REQUEST_ATTENTION)) {
      return row;
    }
    return this.prisma.marketplaceProductRequest.update({
      where: { id: row.id },
      data: { escalatedAt: new Date() },
    }).then(async (updated) => {
      await this.audit(actorId, row.gymId, 'product_request_escalated', row.requestNumber);
      return updated;
    });
  }

  private async touchCancellation<T extends { id: string; gymId: string; status: string; updatedAt: Date; escalatedAt: Date | null; requestNumber: string }>(row: T, actorId: string): Promise<T> {
    if (!escalationDue(row.status, row.updatedAt, row.escalatedAt, new Date(), CANCELLATION_ATTENTION)) {
      return row;
    }
    const updated = await this.prisma.marketplaceCancellation.update({ where: { id: row.id }, data: { escalatedAt: new Date() }, include: { refund: true } });
    await this.audit(actorId, row.gymId, 'cancellation_escalated', row.requestNumber);
    return updated as unknown as T;
  }

  private async touchComplaint<T extends { id: string; gymId: string; status: string; updatedAt: Date; escalatedAt: Date | null; ticketNumber: string }>(row: T, actorId: string): Promise<T> {
    if (!escalationDue(row.status, row.updatedAt, row.escalatedAt, new Date(), COMPLAINT_ATTENTION)) {
      return row;
    }
    const updated = await this.prisma.marketplaceComplaint.update({ where: { id: row.id }, data: { escalatedAt: new Date() } });
    await this.audit(actorId, row.gymId, 'complaint_escalated', row.ticketNumber);
    return updated as unknown as T;
  }

  /**
   * Money the gym recorded as received. The advance is the advance row, or the
   * snapshotted advance for a verified reservation that has no row.
   * An unverified reservation has received nothing.
   */
  private async received(
    tx: Db | PrismaService,
    reservation: MarketplaceReservation,
  ): Promise<{ advancePaise: number; totalPaise: number }> {
    const advanceRows = await tx.marketplaceCounterPayment.findMany({
      where: { reservationId: reservation.id, kind: 'advance' },
    });
    const advancePaise = advanceRows.length > 0
      ? advanceRows.reduce((sum, row) => sum + row.amountPaise, 0)
      : VERIFIED_RESERVATIONS.has(reservation.status) ? reservation.advancePaise : 0;
    return { advancePaise, totalPaise: advancePaise + (await this.balancePaise(tx, reservation.id)) };
  }

  private async balancePaise(tx: Db | PrismaService, reservationId: string): Promise<number> {
    const rows = await tx.marketplaceCounterPayment.findMany({ where: { reservationId, kind: 'balance' } });
    return rows.reduce((sum, row) => sum + row.amountPaise, 0);
  }

  private async release(tx: Db, reservation: MarketplaceReservation, actorId: string, reason: string): Promise<void> {
    await lockProduct(tx, reservation.productId);
    const product = await tx.marketplaceProduct.findUnique({ where: { id: reservation.productId } });
    if (!product) {
      return;
    }
    const reserved = await reservedCount(tx, product.id, null, new Date());
    const held = reservation.quantity ?? 1;
    await tx.marketplaceStockMovement.create({
      data: {
        gymId: reservation.gymId,
        productId: product.id,
        branchId: reservation.branchId,
        reservationId: reservation.id,
        action: 'cancellation',
        quantityBefore: product.quantity,
        quantityAfter: product.quantity,
        reservedBefore: reserved + held,
        reservedAfter: reserved,
        reason,
        actorUserId: actorId,
      },
    });
  }

  private async owned(db: Db | PrismaService, ownerId: string) {
    const gym = await db.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async requireRequest(db: Db | PrismaService, gymId: string, id: string) {
    const row = await db.marketplaceProductRequest.findUnique({ where: { id } });
    if (!row || row.gymId !== gymId) {
      throw new NotFoundException('Product request was not found');
    }
    return row;
  }

  private async requireReservation(db: Db | PrismaService, gymId: string, id: string) {
    const row = await db.marketplaceReservation.findUnique({ where: { id } });
    if (!row || row.gymId !== gymId) {
      throw new NotFoundException(RESERVATION_NOT_FOUND);
    }
    return row;
  }

  private async audit(actorId: string, gymId: string, action: string, reason: string): Promise<void> {
    await this.prisma.marketplaceChange.create({ data: { actorUserId: actorId, gymId, action, reason } });
  }
}

function memberMatches(members: readonly { id: string; fullName: string; contact?: string | null }[], memberId: string, query: string): boolean {
  const member = members.find((row) => row.id === memberId);
  if (!member) {
    return false;
  }
  const needle = query.trim().toLowerCase();
  return member.fullName.toLowerCase().includes(needle) || (member.contact ?? '').toLowerCase().includes(needle);
}

function asStatus(body: object): {
  status: string;
  confirmTransfer?: boolean;
  amountPaise?: number;
  method: string | null;
  transactionReference: string | null;
  refundedAt?: string;
  note?: string;
} {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  const record = body as Record<string, unknown>;
  if (typeof record.status !== 'string') {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  if (record.method !== undefined && (typeof record.method !== 'string' || !REFUND_METHODS.includes(record.method as (typeof REFUND_METHODS)[number]))) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  const amount = record.amountPaise;
  const amountPaise = amount === undefined ? undefined : typeof amount === 'number' && Number.isInteger(amount) ? amount : undefined;
  if (amount !== undefined && amountPaise === undefined) {
    throw new BadRequestException(REFUND_AMOUNT_INVALID);
  }
  return {
    status: record.status,
    confirmTransfer: record.confirmTransfer === true,
    ...(amountPaise !== undefined ? { amountPaise } : {}),
    method: typeof record.method === 'string' ? record.method : null,
    transactionReference: typeof record.transactionReference === 'string' ? record.transactionReference.trim() : null,
    ...(typeof record.refundedAt === 'string' ? { refundedAt: record.refundedAt } : {}),
    ...(typeof record.note === 'string' ? { note: record.note.trim() } : {}),
  };
}
