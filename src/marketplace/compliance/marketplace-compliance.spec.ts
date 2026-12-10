import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseCatalogCreate } from '../catalog/marketplace-catalog.js';
import { decideApproval } from '../payments/marketplace-payment.js';
import { parseReservationRequest } from '../reservations/marketplace-reservation.js';
import { assertFoodListing, complaintClocks, proofBelongsToGym } from './marketplace-compliance.js';

const now = new Date('2026-06-01T00:00:00.000Z');

describe('marketplace security and compliance rules', () => {
  it('rejects a payment proof that belongs to another gym', () => {
    expect(proofBelongsToGym('gym-a', 'gym-b')).toBe(false);
    expect(proofBelongsToGym('gym-a', 'gym-a')).toBe(true);
  });

  it('does not let a cancelled reservation be approved', () => {
    const decision = decideApproval({
      reservationStatus: 'cancelled',
      bankStatus: 'credited',
      amountPaise: 10000,
      advancePaise: 10000,
      paidToUpi: 'gym@okbank',
      expectedUpi: 'gym@okbank',
      utr: '123456789012',
      successfulUtrElsewhere: false,
    });
    expect(decision.outcome).toBe('refuse');
  });

  it('does not accept a client price or a client gym id', () => {
    const reservation = parseReservationRequest({
      memberId: '77777777-7777-4777-8777-777777777777',
      productId: '88888888-8888-4888-8888-888888888888',
      branchId: '13131313-1313-4313-8313-131313131313',
      quantity: 1,
      paymentMethod: 'upi',
      confirmTerms: true,
      idempotencyKey: 'reserve-001',
      sellingPricePaise: 1,
      gymId: '22222222-2222-4222-8222-222222222222',
    });
    expect(reservation).not.toHaveProperty('sellingPricePaise');
    expect(reservation).not.toHaveProperty('gymId');
    const product = parseCatalogCreate({
      name: 'Shaker',
      categoryId: '66666666-6666-4666-8666-666666666666',
      sku: 'SHAKER-1',
      regularPricePaise: 10000,
      sellingPricePaise: 9000,
      quantity: 2,
      gymId: '22222222-2222-4222-8222-222222222222',
    });
    expect(product).not.toHaveProperty('gymId');
    expect(product.sellingPricePaise).toBe(9000);
  });

  it('blocks an expired or incomplete food listing and allows a complete future one', () => {
    const complete = {
      foodCompliance: true,
      manufacturer: 'Ace Foods',
      fssaiLicense: null,
      batchNumber: 'BATCH-1',
      expiryOn: new Date('2026-12-01T00:00:00.000Z'),
    };
    expect(() => assertFoodListing(complete, null, now)).toThrow(ConflictException);
    expect(() => assertFoodListing({ ...complete, expiryOn: new Date('2026-01-01T00:00:00.000Z') }, '12345678901234', now)).toThrow(
      'Food product is expired',
    );
    expect(() => assertFoodListing(complete, '12345678901234', now)).not.toThrow();
    expect(() => assertFoodListing({ ...complete, foodCompliance: false, manufacturer: null, batchNumber: null, expiryOn: null }, null, now)).not.toThrow();
  });

  it('sets complaint acknowledgement at 48 hours and resolution at 30 days', () => {
    const clocks = complaintClocks(now);
    expect(clocks.acknowledgementDueAt.toISOString()).toBe('2026-06-03T00:00:00.000Z');
    expect(clocks.resolutionDueAt.toISOString()).toBe('2026-07-01T00:00:00.000Z');
  });

  it('rejects a second successful use of the same payment reference', () => {
    const decision = decideApproval({
      reservationStatus: 'payment_under_review',
      bankStatus: 'credited',
      amountPaise: 10000,
      advancePaise: 10000,
      paidToUpi: 'gym@okbank',
      expectedUpi: 'gym@okbank',
      utr: '123456789012',
      successfulUtrElsewhere: true,
    });
    expect(decision).toEqual({ outcome: 'refuse', message: 'UTR is already used by another successful payment' });
  });
});
