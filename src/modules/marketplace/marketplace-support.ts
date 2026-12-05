import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { parseReason } from './marketplace-rules.js';

export const SUPPORT_DETAILS_INVALID = 'Support details are not valid';
export const SUPPORT_IMAGE_INVALID = 'Image must be a JPG, PNG, or WebP up to 5 MB';
export const REQUEST_STATUS_INVALID = 'Product request status cannot change that way';
export const REQUEST_REASON_REQUIRED = 'A reason is required for this product request status';
export const TOO_MANY_IMAGES = 'No more than 3 images can be attached';
export const CANCELLATION_STATUS_INVALID = 'Cancellation status cannot change that way';
export const REFUND_STATUS_INVALID = 'Refund status cannot change that way';
export const REFUND_NOT_CONFIRMED = 'Refund must be confirmed after the transfer';
export const REFUND_AMOUNT_INVALID = 'Refund amount is not valid';
export const COMPLAINT_STATUS_INVALID = 'Complaint status cannot change that way';
export const RESOLUTION_REQUIRED = 'Resolution notes are required';
export const OPEN_CANCELLATION = 'A cancellation is already open for this reservation';
export const RESERVATION_NOT_CANCELLABLE = 'Reservation cannot be cancelled';

export const MAX_SUPPORT_IMAGES = 3;
export const ESCALATION_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_INT = 2_147_483_647;
const NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const REQUEST_REASONS = new Set(['rejected', 'not_available', 'closed']);
export const OPEN_REQUESTS = new Set(['submitted', 'in_review', 'contact_member', 'quoted', 'product_available']);
export const CANCELLATION_REASONS = [
  'member_changed_mind',
  'cannot_visit',
  'no_longer_required',
  'product_not_available',
  'wrong_product',
  'product_damaged',
  'payment_issue',
  'gym_cancelled',
  'other',
] as const;
export const COMPLAINT_CATEGORIES = [
  'payment_not_verified',
  'incorrect_recipient',
  'wrong_product',
  'product_not_available',
  'quality_issue',
  'damaged_product',
  'refund_not_received',
  'owner_not_responding',
  'description_mismatch',
  'other',
] as const;
export const REFUND_METHODS = ['cash', 'upi', 'card', 'other'] as const;
export const CANCELLABLE_RESERVATIONS = new Set([
  'reserved',
  'paid',
  'awaiting_payment',
  'payment_under_review',
  'payment_verified',
  'ready_for_pickup',
  'payment_rejected',
  'payment_mismatch',
  'reconciliation_required',
]);

const REQUEST_TRANSITIONS: Record<string, readonly string[]> = {
  submitted: ['in_review', 'closed'],
  in_review: ['rejected', 'not_available', 'contact_member', 'quoted', 'product_available', 'closed'],
  contact_member: ['in_review', 'quoted', 'product_available', 'not_available', 'rejected', 'closed'],
  quoted: ['product_available', 'not_available', 'rejected', 'closed'],
  product_available: ['closed'],
  rejected: ['closed'],
  not_available: ['product_available', 'closed'],
  closed: [],
};

const CANCELLATION_TRANSITIONS: Record<string, readonly string[]> = {
  requested: ['in_review', 'approved', 'rejected'],
  in_review: ['approved', 'rejected'],
  approved: [],
  rejected: [],
};

const REFUND_TRANSITIONS: Record<string, readonly string[]> = {
  requested: ['approved', 'rejected', 'failed'],
  approved: ['refund_pending', 'failed'],
  refund_pending: ['refunded', 'failed'],
  failed: ['refund_pending'],
  rejected: [],
  refunded: [],
};

const COMPLAINT_TRANSITIONS: Record<string, readonly string[]> = {
  submitted: ['investigating', 'escalated'],
  investigating: ['escalated', 'resolved'],
  escalated: ['investigating', 'resolved'],
  resolved: ['closed'],
  closed: [],
};

export interface ProductRequestInput {
  memberId: string;
  productName: string;
  productNameKey: string;
  brand: string;
  description: string;
  categoryLabel: string;
  variantLabel: string;
  quantity: number;
  budgetPaise: number | null;
  note: string | null;
}

export function supportNumber(prefix: 'PRQ' | 'CAN' | 'CMP'): string {
  const bytes = randomBytes(8);
  let number = `${prefix}-`;
  for (const byte of bytes) {
    number += NUMBER_ALPHABET[byte % NUMBER_ALPHABET.length];
  }
  return number;
}

export function parseProductRequest(body: object, memberIdParser: (value: unknown) => string): ProductRequestInput {
  const record = asRecord(body);
  const productName = requiredText(record.productName, 1, 120);
  const budget = record.budgetPaise;
  return {
    memberId: memberIdParser(record.memberId),
    productName,
    productNameKey: productName.toLowerCase(),
    brand: requiredText(record.brand, 1, 80),
    description: requiredText(record.description, 1, 2000),
    categoryLabel: requiredText(record.categoryLabel, 1, 80),
    variantLabel: requiredText(record.variantLabel, 1, 80),
    quantity: parseQuantity(record.quantity),
    budgetPaise: budget === undefined || budget === null || budget === '' ? null : parseBudget(budget),
    note: optionalText(record.note, 500),
  };
}

export function requestTransition(from: string, to: string, reason: string | null): void {
  if (!REQUEST_TRANSITIONS[from]?.includes(to)) {
    throw new BadRequestException(REQUEST_STATUS_INVALID);
  }
  if (REQUEST_REASONS.has(to) && (reason === null || reason.length < 1)) {
    throw new BadRequestException(REQUEST_REASON_REQUIRED);
  }
}

export function parseCancellation(body: object): { reservationId: string; reason: (typeof CANCELLATION_REASONS)[number]; note: string | null } {
  const record = asRecord(body);
  const reason = record.reason;
  if (typeof reason !== 'string' || !CANCELLATION_REASONS.includes(reason as (typeof CANCELLATION_REASONS)[number])) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  if (typeof record.reservationId !== 'string') {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  return {
    reservationId: record.reservationId,
    reason: reason as (typeof CANCELLATION_REASONS)[number],
    note: optionalText(record.note, 500),
  };
}

export function cancellationTransition(from: string, to: string, reason: string | null): void {
  if (!CANCELLATION_TRANSITIONS[from]?.includes(to)) {
    throw new BadRequestException(CANCELLATION_STATUS_INVALID);
  }
  if (to === 'rejected' && (reason === null || reason.length < 1)) {
    throw new BadRequestException(REQUEST_REASON_REQUIRED);
  }
}

export function refundTransition(input: {
  from: string;
  to: string;
  confirmTransfer: boolean;
  amountPaise: number;
  maxPaise: number;
  method: string | null;
  transactionReference: string | null;
  refundedAt: Date | null;
}): void {
  if (!REFUND_TRANSITIONS[input.from]?.includes(input.to)) {
    throw new BadRequestException(REFUND_STATUS_INVALID);
  }
  if (input.amountPaise < 1 || input.amountPaise > input.maxPaise) {
    throw new BadRequestException(REFUND_AMOUNT_INVALID);
  }
  if (input.to !== 'refunded') {
    return;
  }
  if (!input.confirmTransfer || !input.refundedAt || !input.method) {
    throw new BadRequestException(REFUND_NOT_CONFIRMED);
  }
  if (input.method === 'upi' && (input.transactionReference === null || input.transactionReference.length < 6)) {
    throw new BadRequestException(REFUND_NOT_CONFIRMED);
  }
}

export function parseComplaint(body: object, memberIdParser: (value: unknown) => string): {
  memberId: string;
  reservationId: string | null;
  category: (typeof COMPLAINT_CATEGORIES)[number];
  description: string;
} {
  const record = asRecord(body);
  const category = record.category;
  if (typeof category !== 'string' || !COMPLAINT_CATEGORIES.includes(category as (typeof COMPLAINT_CATEGORIES)[number])) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  const reservationId = record.reservationId;
  return {
    memberId: memberIdParser(record.memberId),
    reservationId: reservationId === undefined || reservationId === null || reservationId === '' ? null : memberIdParser(reservationId),
    category: category as (typeof COMPLAINT_CATEGORIES)[number],
    description: requiredText(record.description, 1, 2000),
  };
}

export function complaintTransition(from: string, to: string, resolution: string | null): void {
  if (!COMPLAINT_TRANSITIONS[from]?.includes(to)) {
    throw new BadRequestException(COMPLAINT_STATUS_INVALID);
  }
  if (to === 'resolved' && (resolution === null || resolution.length < 1)) {
    throw new BadRequestException(RESOLUTION_REQUIRED);
  }
}

export function escalationDue(status: string, updatedAt: Date, escalatedAt: Date | null, now: Date, open: readonly string[]): boolean {
  if (escalatedAt || !open.includes(status)) {
    return false;
  }
  return updatedAt.getTime() + ESCALATION_AFTER_MS <= now.getTime();
}

export function imageSlotAvailable(currentCount: number): boolean {
  return currentCount < MAX_SUPPORT_IMAGES;
}

export function parseSupportNote(body: object): string {
  return requiredText(asRecord(body).note, 1, 500);
}

export function supportReason(body: object): string {
  return parseReason(body);
}

export function optionalSupportReason(body: object): string | null {
  const reason = asRecord(body).reason;
  if (reason === undefined || reason === null || reason === '') {
    return null;
  }
  return parseReason(body);
}

function parseQuantity(value: unknown): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  return parsed;
}

function parseBudget(value: unknown): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_INT) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  return parsed;
}

function requiredText(value: unknown, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  const text = value.trim();
  if (text.length < min || text.length > max) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  return text;
}

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return requiredText(value, 1, max);
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(SUPPORT_DETAILS_INVALID);
  }
  return body as Record<string, unknown>;
}
