import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  amountsMatch,
  balanceDue,
  canMarkReady,
  canRecordCounterPayment,
  finalReceived,
  parseAdjustment,
  parseBalancePayment,
  parseHandover,
  parsePickupSearch,
} from './marketplace-pickup.js';

describe('counter pickup amounts', () => {
  it('keeps the advance and the counter balance as parts of the product total', () => {
    expect(finalReceived(10000, 90000)).toBe(100000);
    expect(amountsMatch(100000, 10000, 90000, 0)).toBe(true);
    expect(balanceDue(90000, [-10000])).toBe(80000);
    expect(amountsMatch(100000, 10000, 80000, -10000)).toBe(true);
    expect(amountsMatch(100000, 10000, 85000, 0)).toBe(false);
  });

  it('rejects a balance that is not a whole number of paise and a zero adjustment', () => {
    expect(() => parseBalancePayment({ amountPaise: 0, method: 'cash', idempotencyKey: 'balance-01' })).toThrow(
      BadRequestException,
    );
    expect(parseBalancePayment({ amountPaise: 50000, method: 'upi', idempotencyKey: 'balance-01' }).method).toBe('upi');
    expect(() => parseAdjustment({ adjustmentPaise: 0, reason: 'none' })).toThrow(BadRequestException);
    expect(parseAdjustment({ adjustmentPaise: -5000, reason: 'Damaged tin' }).amountPaise).toBe(-5000);
  });

  it('requires an authorized handover and a collector name when the member is not present', () => {
    expect(() => parseHandover({ memberConfirmed: true, idempotencyKey: 'pickup-0001' })).toThrow(
      'Product handover must be confirmed',
    );
    expect(parseHandover({ confirm: true, memberConfirmed: true, idempotencyKey: 'pickup-0001' }).collectorName).toBeNull();
    expect(() => parseHandover({ confirm: true, memberConfirmed: false, idempotencyKey: 'pickup-0001' })).toThrow(
      'Collector name is required',
    );
    expect(canMarkReady('payment_verified')).toBe(true);
    expect(canRecordCounterPayment('payment_verified')).toBe(false);
    expect(canRecordCounterPayment('ready_for_pickup')).toBe(true);
  });

  it('searches by reservation number or member identity', () => {
    expect(parsePickupSearch({ reservationNumber: 'RSV-ABC123' }).member).toBeNull();
    expect(parsePickupSearch({ member: 'Rahul' }).reservationNumber).toBeNull();
    expect(() => parsePickupSearch({})).toThrow(BadRequestException);
  });

  it('rejects an adjustment that would make the balance negative', () => {
    expect(() => balanceDue(90000, [-90001])).toThrow(BadRequestException);
  });
});
