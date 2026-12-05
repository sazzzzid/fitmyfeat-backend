import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { parseIdempotencyKey } from './marketplace-inventory.js';
import {
  MARKETPLACE_VALUES_INVALID,
  parseId,
  parseReason,
} from './marketplace-rules.js';
import { parsePaymentMethod } from './marketplace-seller.js';

export const MEMBER_NOT_FOUND = 'Member was not found';
export const MEMBER_NOT_ACTIVE = 'Member account is not active';
export const PAYMENT_PROFILE_INACTIVE = 'Payment profile is not active';
export const QUANTITY_INVALID = 'Reservation quantity is not valid';
export const RESERVATION_MISMATCH = 'Reservation request does not match the original';
export const PAYMENT_NOT_VERIFIABLE = 'Payment cannot be verified';
export const PAYMENT_NOT_REJECTABLE = 'Payment cannot be rejected';
export const PAYMENT_NOT_RECONCILABLE = 'Payment cannot be reconciled';
export const RESERVATION_NOT_READY = 'Reservation is not ready for pickup';
export const PROOF_NOT_ACCEPTED = 'Reservation is not awaiting payment';
export const ADVANCE_PERCENT_INVALID = 'Advance percentage is not valid';
export const PRODUCT_PRICE_INVALID = 'Product price is not valid';

export const MAX_RESERVATION_QUANTITY = 100;
const MAX_INT = 2_147_483_647;
const NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface ReservationRequest {
  memberId: string;
  productId: string;
  branchId: string;
  quantity: number;
  paymentMethod: 'recorded' | 'upi';
  idempotencyKey: string;
  variant: { name: string; value: string } | null;
}

export interface ReservationQuoteRequest {
  memberId: string;
  productId: string;
  quantity: number;
  variant: { name: string; value: string } | null;
}

export interface ReservationAmounts {
  unitPricePaise: number;
  quantity: number;
  totalPaise: number;
  advancePercent: number;
  advancePaise: number;
  remainingPaise: number;
}

export function advancePaise(totalPaise: number, percent: number): number {
  return Math.floor((totalPaise * percent + 50) / 100);
}

export function reservationAmounts(
  unitPricePaise: number,
  quantity: number,
  percent: number,
): ReservationAmounts {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 1 || unitPricePaise > MAX_INT) {
    throw new BadRequestException(PRODUCT_PRICE_INVALID);
  }
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_RESERVATION_QUANTITY ||
    unitPricePaise > Math.floor(MAX_INT / quantity)
  ) {
    throw new BadRequestException(QUANTITY_INVALID);
  }
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new BadRequestException(ADVANCE_PERCENT_INVALID);
  }
  const totalPaise = unitPricePaise * quantity;
  const advance = advancePaise(totalPaise, percent);
  return {
    unitPricePaise,
    quantity,
    totalPaise,
    advancePercent: percent,
    advancePaise: advance,
    remainingPaise: totalPaise - advance,
  };
}

export function parseReservationRequest(body: object): ReservationRequest {
  const record = asRecord(body);
  if (record.confirmTerms !== true) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const quote = parseReservationQuote(body);
  return {
    ...quote,
    branchId: parseId(record.branchId),
    paymentMethod: parsePaymentMethod(body),
    idempotencyKey: parseReservationKey(record.idempotencyKey),
  };
}

export function parseReservationQuote(body: object): ReservationQuoteRequest {
  const record = asRecord(body);
  return {
    memberId: parseId(record.memberId),
    productId: parseId(record.productId),
    quantity: parseReservationQuantity(record.quantity),
    variant: parseVariant(record.variant),
  };
}

export function parseMarketplaceSettings(body: object): {
  enabled?: boolean;
  advancePercent?: number;
  reason: string;
} {
  const record = asRecord(body);
  const reason = parseReason(body);
  if (record.enabled === undefined && record.advancePercent === undefined) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  if (record.enabled !== undefined && typeof record.enabled !== 'boolean') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  if (record.advancePercent !== undefined && !validPercent(record.advancePercent)) {
    throw new BadRequestException(ADVANCE_PERCENT_INVALID);
  }
  return {
    ...(record.enabled !== undefined ? { enabled: record.enabled } : {}),
    ...(record.advancePercent !== undefined ? { advancePercent: record.advancePercent as number } : {}),
    reason,
  };
}

export function selectedVariant(
  stored: unknown,
  requested: { name: string; value: string } | null,
): { name: string; value: string } | null {
  if (requested === null) {
    return null;
  }
  const rows = Array.isArray(stored) ? stored : [];
  const match = rows.some((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return false;
    }
    const row = item as { name?: unknown; value?: unknown };
    return row.name === requested.name && row.value === requested.value;
  });
  if (!match) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return requested;
}

export function sameReservationRequest(
  existing: {
    memberId?: string | null;
    productId: string;
    quantity?: number | null;
    branchId?: string | null;
    paymentMethod?: string | null;
    variantName?: string | null;
    variantValue?: string | null;
  },
  input: ReservationRequest,
): boolean {
  return (
    existing.memberId === input.memberId &&
    existing.productId === input.productId &&
    (existing.quantity ?? 1) === input.quantity &&
    existing.branchId === input.branchId &&
    (existing.paymentMethod ?? 'recorded') === input.paymentMethod &&
    (existing.variantName ?? null) === (input.variant?.name ?? null) &&
    (existing.variantValue ?? null) === (input.variant?.value ?? null)
  );
}

export function reservationNumber(): string {
  const bytes = randomBytes(10);
  let number = 'RSV-';
  for (const byte of bytes) {
    number += NUMBER_ALPHABET[byte % NUMBER_ALPHABET.length];
  }
  return number;
}

export function memberCanReserve(member: {
  gymId: string;
  accountStatus: string;
  leftAt: Date | null;
}, gymId: string): void {
  if (member.gymId !== gymId) {
    throw new NotFoundException(MEMBER_NOT_FOUND);
  }
  if (member.leftAt || member.accountStatus !== 'active') {
    throw new ConflictException(MEMBER_NOT_ACTIVE);
  }
}

function parseReservationQuantity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_RESERVATION_QUANTITY) {
    throw new BadRequestException(QUANTITY_INVALID);
  }
  return value;
}

function parseReservationKey(value: unknown): string {
  try {
    return parseIdempotencyKey(value);
  } catch {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
}

function parseVariant(value: unknown): { name: string; value: string } | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const row = value as { name?: unknown; value?: unknown };
  if (typeof row.name !== 'string' || typeof row.value !== 'string') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const name = row.name.trim();
  const variantValue = row.value.trim();
  if (name.length < 1 || name.length > 40 || variantValue.length < 1 || variantValue.length > 40) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return { name, value: variantValue };
}

function validPercent(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return body as Record<string, unknown>;
}
