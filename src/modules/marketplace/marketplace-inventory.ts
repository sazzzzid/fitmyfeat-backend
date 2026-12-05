import { BadRequestException, ConflictException } from '@nestjs/common';

export const STOCK_NEGATIVE = 'Stock cannot be negative';
export const STOCK_BELOW_RESERVED = 'Stock cannot fall below reserved quantity';
export const STOCK_VALUES_INVALID = 'Stock values are not valid';
export const RESERVATION_EXPIRED = 'Reservation expired';
export const HOLD_MINUTES = 30;

export const STOCK_ACTIONS = [
  'purchase',
  'correction',
  'hold',
  'confirmation',
  'cancellation',
  'pickup',
  'damaged',
  'expired',
  'adjustment',
] as const;

export type StockAction = (typeof STOCK_ACTIONS)[number];

export function availableUnits(stockOnHand: number, reservedQuantity: number): number {
  return stockOnHand - reservedQuantity;
}

export function nextStockOnHand(stockOnHand: number, delta: number, reservedQuantity: number): number {
  if (!Number.isInteger(stockOnHand) || !Number.isInteger(delta) || !Number.isInteger(reservedQuantity)) {
    throw new BadRequestException(STOCK_VALUES_INVALID);
  }
  const next = stockOnHand + delta;
  if (next < 0) {
    throw new BadRequestException(STOCK_NEGATIVE);
  }
  if (next < reservedQuantity) {
    throw new ConflictException(STOCK_BELOW_RESERVED);
  }
  return next;
}

export function holdExpiresAt(now: Date): Date {
  return new Date(now.getTime() + HOLD_MINUTES * 60_000);
}

const CONFIRMED_HOLD = new Set([
  'paid',
  'payment_under_review',
  'payment_mismatch',
  'payment_verified',
  'ready_for_pickup',
  'reconciliation_required',
]);

export function reservedUnits(rows: readonly { quantity?: number | null }[]): number {
  return rows.reduce((sum, row) => sum + (typeof row.quantity === 'number' ? row.quantity : 1), 0);
}

export function holdsStock(
  row: { status: string; holdExpiresAt?: Date | null; paymentDeadline?: Date | null },
  now: Date,
): boolean {
  if (CONFIRMED_HOLD.has(row.status)) {
    return true;
  }
  if (
    row.status !== 'reserved' &&
    row.status !== 'awaiting_payment' &&
    row.status !== 'payment_rejected'
  ) {
    return false;
  }
  const deadline = row.paymentDeadline ?? row.holdExpiresAt;
  return deadline == null || deadline.getTime() > now.getTime();
}

export function adjustmentDelta(action: StockAction, body: object): number {
  const record = asRecord(body);
  if (action === 'purchase' || action === 'damaged' || action === 'expired') {
    const quantity = record.quantity;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) {
      throw new BadRequestException(STOCK_VALUES_INVALID);
    }
    return action === 'purchase' ? quantity : -quantity;
  }
  if (action === 'correction' || action === 'adjustment') {
    const delta = record.quantityDelta;
    if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0) {
      throw new BadRequestException(STOCK_VALUES_INVALID);
    }
    return delta;
  }
  throw new BadRequestException(STOCK_VALUES_INVALID);
}

export function parseStockAction(value: unknown): StockAction {
  if (typeof value !== 'string' || !STOCK_ACTIONS.includes(value as StockAction)) {
    throw new BadRequestException(STOCK_VALUES_INVALID);
  }
  if (value === 'hold' || value === 'confirmation' || value === 'cancellation' || value === 'pickup') {
    throw new BadRequestException(STOCK_VALUES_INVALID);
  }
  return value as StockAction;
}

export function parseIdempotencyKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(value)) {
    throw new BadRequestException(STOCK_VALUES_INVALID);
  }
  return value;
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(STOCK_VALUES_INVALID);
  }
  return body as Record<string, unknown>;
}
