import { describe, expect, it } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { availableUnits, holdsStock, nextStockOnHand } from './marketplace-inventory.js';

describe('marketplace inventory math', () => {
  it('keeps available stock equal to stock on hand minus reserved units', () => {
    expect(availableUnits(20, 4)).toBe(16);
    expect(availableUnits(1, 1)).toBe(0);
  });

  it('rejects a stock level below zero or below the reserved quantity', () => {
    expect(() => nextStockOnHand(5, -6, 0)).toThrow(BadRequestException);
    expect(() => nextStockOnHand(5, -2, 4)).toThrow(ConflictException);
    expect(nextStockOnHand(5, -1, 4)).toBe(4);
  });

  it('keeps a paid reservation reserved and releases an expired hold', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    expect(holdsStock({ status: 'paid', holdExpiresAt: new Date('2020-01-01T00:00:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'payment_verified', paymentDeadline: new Date('2020-01-01T00:00:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'awaiting_payment', paymentDeadline: new Date('2026-06-01T00:30:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'reserved', holdExpiresAt: new Date('2026-06-01T00:30:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'awaiting_payment', paymentDeadline: new Date('2026-05-01T00:00:00.000Z') }, now)).toBe(false);
    expect(holdsStock({ status: 'payment_rejected', paymentDeadline: new Date('2026-06-01T00:30:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'payment_rejected', paymentDeadline: new Date('2026-05-01T00:00:00.000Z') }, now)).toBe(false);
    expect(holdsStock({ status: 'payment_mismatch', paymentDeadline: new Date('2020-01-01T00:00:00.000Z') }, now)).toBe(true);
    expect(holdsStock({ status: 'cancelled' }, now)).toBe(false);
  });
});
