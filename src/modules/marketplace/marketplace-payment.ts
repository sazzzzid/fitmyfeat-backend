import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { parseIdempotencyKey } from './marketplace-inventory.js';
import { PROOF_NOT_ACCEPTED } from './marketplace-reservation.js';
import { MARKETPLACE_VALUES_INVALID } from './marketplace-rules.js';
import { parseUpi } from './marketplace-seller.js';

export const PAYMENT_DETAILS_INVALID = 'Payment details are not valid';
export const PAYMENT_SCREENSHOT_INVALID =
  'Payment screenshot must be a JPG, PNG, or WebP image up to 5 MB';
export const PAYMENT_AMOUNT_MISMATCH = 'Payment amount does not match the reservation advance';
export const PAYMENT_UTR_DUPLICATE = 'UTR is already used by another successful payment';
export const PAYMENT_PENDING = 'Pending payments cannot be approved';
export const PAYMENT_FAILED = 'Failed payments cannot be approved';
export const PAYMENT_ACCOUNT_MISMATCH = 'Payment was not received in the configured UPI account';
export const PAYMENT_ALREADY_UNDER_REVIEW = 'Payment is already under review';
export const SUBMISSION_MISMATCH = 'Payment submission does not match the original';
export const PAYMENT_SCREENSHOT_NOT_FOUND = 'Payment screenshot was not found';

const MAX_INT = 2_147_483_647;
const FUTURE_SKEW_MS = 5 * 60_000;
const UTR = /^[A-Za-z0-9]{6,35}$/;
const SECRETS = ['upiPin', 'pin', 'otp', 'cardNumber', 'cvv', 'debitCard', 'accountNumber'];

export const OPEN_PAYMENT_REVIEWS = [
  'payment_under_review',
  'payment_mismatch',
  'reconciliation_required',
] as const;

export type BankStatus = 'credited' | 'pending' | 'failed';

export interface PaymentSubmission {
  amountPaise: number;
  utr: string | null;
  paidAt: Date;
  payerUpi: string;
  paidToUpi: string;
  comment: string | null;
  idempotencyKey: string | null;
}

export interface SubmissionRoute {
  reservationStatus: string;
  reviewState: string;
  openReconciliation: boolean;
  keepReservationStatus: boolean;
  reconciliationKind: 'wrong_account' | 'duplicate_payment' | null;
}

export function screenshotHash(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function utrKey(utr: string | null): string | null {
  return utr === null ? null : utr.toUpperCase();
}

export function parsePaymentSubmission(body: object, now: Date): PaymentSubmission {
  const record = asRecord(body);
  for (const key of SECRETS) {
    if (record[key] !== undefined) {
      throw new BadRequestException(PAYMENT_DETAILS_INVALID);
    }
  }
  return {
    amountPaise: parseAmount(record.amountPaise),
    utr: parseUtr(record.utr),
    paidAt: parsePaidAt(record.paidAt, now),
    payerUpi: parseUpi(record.payerUpi),
    paidToUpi: parseUpi(record.paidToUpi),
    comment: parseComment(record.comment),
    idempotencyKey: parseOptionalKey(record.idempotencyKey),
  };
}

export function parseBankStatus(body: object): BankStatus {
  const value = asRecord(body).bankStatus;
  if (value === 'credited' || value === 'pending' || value === 'failed') {
    return value;
  }
  throw new BadRequestException(PAYMENT_DETAILS_INVALID);
}

export function parsePaymentNote(body: object): string {
  const value = asRecord(body).note;
  if (typeof value !== 'string') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const note = value.trim();
  if (note.length < 1 || note.length > 500) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return note;
}

export function routePaymentSubmission(input: {
  status: string;
  paymentMethod: string | null;
  advancePaise: number;
  expectedUpi: string | null;
  deadline: Date | null;
  now: Date;
  amountPaise: number;
  paidToUpi: string;
}): { type: 'expire' } | { type: 'reject'; message: string } | ({ type: 'accept' } & SubmissionRoute) {
  if ((input.paymentMethod ?? 'recorded') !== 'upi') {
    return { type: 'reject', message: 'UPI payment details are only accepted for a UPI reservation' };
  }
  if (input.status === 'cancelled' || input.status === 'expired') {
    return { type: 'reject', message: PROOF_NOT_ACCEPTED };
  }
  if (isOpenReview(input.status)) {
    return { type: 'reject', message: PAYMENT_ALREADY_UNDER_REVIEW };
  }
  if (isConfirmedPayment(input.status)) {
    return {
      type: 'accept',
      reservationStatus: keepsFulfilment(input.status) ? input.status : 'reconciliation_required',
      reviewState: 'duplicate_payment',
      openReconciliation: true,
      keepReservationStatus: keepsFulfilment(input.status),
      reconciliationKind: 'duplicate_payment',
    };
  }
  if (!canSubmit(input.status)) {
    return { type: 'reject', message: PROOF_NOT_ACCEPTED };
  }
  if (input.deadline && input.deadline.getTime() <= input.now.getTime()) {
    return { type: 'expire' };
  }
  if (input.amountPaise !== input.advancePaise) {
    return {
      type: 'accept',
      reservationStatus: 'payment_mismatch',
      reviewState: 'mismatch',
      openReconciliation: false,
      keepReservationStatus: false,
      reconciliationKind: null,
    };
  }
  if (!input.expectedUpi || input.paidToUpi !== input.expectedUpi) {
    return {
      type: 'accept',
      reservationStatus: 'reconciliation_required',
      reviewState: 'reconciliation',
      openReconciliation: true,
      keepReservationStatus: false,
      reconciliationKind: 'wrong_account',
    };
  }
  return {
    type: 'accept',
    reservationStatus: 'payment_under_review',
    reviewState: 'under_review',
    openReconciliation: false,
    keepReservationStatus: false,
    reconciliationKind: null,
  };
}

export function decideApproval(input: {
  reservationStatus: string;
  bankStatus: BankStatus;
  amountPaise: number | null;
  advancePaise: number;
  paidToUpi: string | null;
  expectedUpi: string | null;
  utr: string | null;
  successfulUtrElsewhere: boolean;
}):
  | { outcome: 'approve' }
  | { outcome: 'pending' }
  | { outcome: 'refuse'; message: string } {
  if (input.bankStatus === 'pending') {
    return { outcome: 'pending' };
  }
  if (input.bankStatus === 'failed') {
    return { outcome: 'refuse', message: PAYMENT_FAILED };
  }
  if (input.amountPaise === null || input.amountPaise !== input.advancePaise) {
    return { outcome: 'refuse', message: PAYMENT_AMOUNT_MISMATCH };
  }
  if (!input.expectedUpi || input.paidToUpi !== input.expectedUpi) {
    return { outcome: 'refuse', message: PAYMENT_ACCOUNT_MISMATCH };
  }
  if (input.utr && input.successfulUtrElsewhere) {
    return { outcome: 'refuse', message: PAYMENT_UTR_DUPLICATE };
  }
  if (input.reservationStatus !== 'payment_under_review') {
    return { outcome: 'refuse', message: 'Payment cannot be verified' };
  }
  return { outcome: 'approve' };
}

export function canRejectPayment(status: string): boolean {
  return isOpenReview(status);
}

export function escalationDue(
  status: string,
  deadline: Date | null,
  escalatedAt: Date | null,
  now: Date,
): boolean {
  if (escalatedAt || !deadline || !isOpenReview(status)) {
    return false;
  }
  return deadline.getTime() <= now.getTime();
}

export function samePaymentSubmission(
  existing: {
    amountPaise: number | null;
    utr: string | null;
    paidAt: Date | null;
    payerUpi: string | null;
    paidToUpi: string | null;
    comment: string | null;
    screenshotSha256: string | null;
  },
  submitted: PaymentSubmission,
  screenshotSha256: string | null,
): boolean {
  return (
    existing.amountPaise === submitted.amountPaise &&
    utrKey(existing.utr) === utrKey(submitted.utr) &&
    existing.paidAt?.getTime() === submitted.paidAt.getTime() &&
    existing.payerUpi === submitted.payerUpi &&
    existing.paidToUpi === submitted.paidToUpi &&
    (existing.comment ?? null) === submitted.comment &&
    (existing.screenshotSha256 ?? null) === screenshotSha256
  );
}

function canSubmit(status: string): boolean {
  return status === 'awaiting_payment' || status === 'reserved' || status === 'payment_rejected';
}

function isOpenReview(status: string): boolean {
  return (OPEN_PAYMENT_REVIEWS as readonly string[]).includes(status);
}

function isConfirmedPayment(status: string): boolean {
  return (
    status === 'payment_verified' ||
    status === 'paid' ||
    status === 'ready_for_pickup' ||
    status === 'picked_up' ||
    status === 'fulfilled'
  );
}

function keepsFulfilment(status: string): boolean {
  return status === 'ready_for_pickup' || status === 'picked_up' || status === 'fulfilled';
}

function parseAmount(value: unknown): number {
  const amount =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^[0-9]+$/.test(value)
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_INT) {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  return amount;
}

function parseUtr(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  const utr = value.trim();
  if (utr.length === 0) {
    return null;
  }
  if (!UTR.test(utr)) {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  return utr;
}

function parsePaidAt(value: unknown, now: Date): Date {
  if (typeof value !== 'string') {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  const paidAt = new Date(value.trim());
  if (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > now.getTime() + FUTURE_SKEW_MS) {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  return paidAt;
}

function parseComment(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  const comment = value.trim();
  if (comment.length === 0) {
    return null;
  }
  if (comment.length > 500) {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  return comment;
}

function parseOptionalKey(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  try {
    return parseIdempotencyKey(value);
  } catch {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(PAYMENT_DETAILS_INVALID);
  }
  return body as Record<string, unknown>;
}
