import { BadRequestException } from '@nestjs/common';
import { parseIdempotencyKey } from './marketplace-inventory.js';
import { parseReason } from './marketplace-rules.js';

export const COUNTER_DETAILS_INVALID = 'Counter payment details are not valid';
export const BALANCE_TOO_MUCH = 'Balance payment is more than the amount due';
export const BALANCE_MISMATCH = 'Balance payment does not match the amount due';
export const ADJUSTMENT_INVALID = 'Balance adjustment is not valid';
export const ALREADY_PICKED_UP = 'Reservation was already picked up';
export const NOT_READY_FOR_PICKUP = 'Reservation is not ready for pickup';
export const RECEIPT_NOT_READY = 'Reservation has not been picked up';
export const HANDOVER_NOT_CONFIRMED = 'Product handover must be confirmed';
export const COLLECTOR_REQUIRED = 'Collector name is required';
export const PICKUP_MISMATCH = 'Pickup request does not match the original';

const MAX_INT = 2_147_483_647;
export const COUNTER_METHODS = ['cash', 'upi', 'card', 'other'] as const;
export type CounterMethod = (typeof COUNTER_METHODS)[number];

export const CONFIRMED_STATUSES = ['payment_verified', 'paid'] as const;
export const AWAITING_STATUSES = ['ready_for_pickup'] as const;
export const COMPLETED_STATUSES = ['picked_up', 'fulfilled'] as const;

export function balanceDue(remainingPaise: number, adjustments: readonly number[]): number {
  const due = remainingPaise + adjustments.reduce((sum, amount) => sum + amount, 0);
  if (!Number.isInteger(due) || due < 0 || due > MAX_INT) {
    throw new BadRequestException(ADJUSTMENT_INVALID);
  }
  return due;
}

export function finalReceived(advancePaise: number, balancePaise: number): number {
  return advancePaise + balancePaise;
}

export function amountsMatch(totalPaise: number, advancePaise: number, balancePaise: number, adjustmentPaise: number): boolean {
  return finalReceived(advancePaise, balancePaise) === totalPaise + adjustmentPaise;
}

export function canMarkReady(status: string): boolean {
  return status === 'payment_verified' || status === 'paid';
}

export function canRecordCounterPayment(status: string): boolean {
  return status === 'ready_for_pickup';
}

export function parseBalancePayment(body: object): {
  amountPaise: number;
  method: CounterMethod;
  note: string | null;
  idempotencyKey: string;
} {
  const record = asRecord(body);
  const method = record.method;
  if (typeof method !== 'string' || !COUNTER_METHODS.includes(method as CounterMethod)) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return {
    amountPaise: parseAmount(record.amountPaise),
    method: method as CounterMethod,
    note: parseNote(record.note),
    idempotencyKey: parseKey(record.idempotencyKey),
  };
}

export function parseAdjustment(body: object): { amountPaise: number; reason: string } {
  const amount = asRecord(body).adjustmentPaise;
  const parsed =
    typeof amount === 'number'
      ? amount
      : typeof amount === 'string' && /^-?[0-9]+$/.test(amount)
        ? Number(amount)
        : Number.NaN;
  if (!Number.isInteger(parsed) || parsed === 0 || parsed < -MAX_INT || parsed > MAX_INT) {
    throw new BadRequestException(ADJUSTMENT_INVALID);
  }
  return { amountPaise: parsed, reason: parseReason(body) };
}

export function parseHandover(body: object): {
  memberConfirmed: boolean;
  collectorName: string | null;
  idempotencyKey: string;
} {
  const record = asRecord(body);
  if (record.confirm !== true) {
    throw new BadRequestException(HANDOVER_NOT_CONFIRMED);
  }
  if (typeof record.memberConfirmed !== 'boolean') {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  const collectorName = parseCollector(record.collectorName);
  if (record.memberConfirmed && collectorName !== null) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  if (!record.memberConfirmed && collectorName === null) {
    throw new BadRequestException(COLLECTOR_REQUIRED);
  }
  return {
    memberConfirmed: record.memberConfirmed,
    collectorName,
    idempotencyKey: parseKey(record.idempotencyKey),
  };
}

export function parsePickupSearch(query: { reservationNumber?: string; member?: string }): {
  reservationNumber: string | null;
  member: string | null;
} {
  const reservationNumber = clean(query.reservationNumber, 4, 40);
  const member = clean(query.member, 2, 80);
  if (reservationNumber === null && member === null) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return { reservationNumber, member };
}

export function sameBalancePayment(
  existing: { amountPaise: number; method: string; note: string | null },
  submitted: { amountPaise: number; method: string; note: string | null },
): boolean {
  return (
    existing.amountPaise === submitted.amountPaise &&
    existing.method === submitted.method &&
    (existing.note ?? null) === submitted.note
  );
}

function parseAmount(value: unknown): number {
  const amount =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^[0-9]+$/.test(value)
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_INT) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return amount;
}

function parseNote(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  const note = value.trim();
  if (note.length < 1 || note.length > 500) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return note;
}

function parseCollector(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  const name = value.trim();
  if (name.length < 1 || name.length > 80) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return name;
}

function parseKey(value: unknown): string {
  try {
    return parseIdempotencyKey(value);
  } catch {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
}

function clean(value: string | undefined, min: number, max: number): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return trimmed;
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(COUNTER_DETAILS_INVALID);
  }
  return body as Record<string, unknown>;
}
