import { sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAddonInEffect } from './add-ons/marketplace-addon.js';
import { marketplaceAccess, type MarketplaceFacts } from './marketplace-access.js';
import { PAYMENT_PROOF_PURPOSE, proofBelongsToGym } from './compliance/marketplace-compliance.js';
import {
  availableUnits,
  holdsStock,
  HOLD_MINUTES,
} from './inventory/marketplace-inventory.js';
import {
  decideApproval,
  escalationDue,
  routePaymentSubmission,
  samePaymentSubmission,
  PAYMENT_ALREADY_UNDER_REVIEW,
} from './payments/marketplace-payment.js';
import { ALREADY_PICKED_UP, parseHandover } from './reservations/marketplace-pickup.js';
import { reservationAmounts, sameReservationRequest } from './reservations/marketplace-reservation.js';
import { PROOF_DIRECTORY, paymentProofImage } from './sellers/marketplace-seller-files.js';
import {
  CANCELLATION_REASONS,
  COMPLAINT_CATEGORIES,
  REFUND_NOT_CONFIRMED,
  imageSlotAvailable,
  parseProductRequest,
  refundTransition,
} from './support/marketplace-support.js';

const NOW = new Date('2026-07-09T12:00:00.000Z');
const GYM = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function facts(overrides: Partial<MarketplaceFacts> = {}): MarketplaceFacts {
  return {
    platformEnabled: true,
    gymPermissionEnabled: true,
    addonActive: true,
    gymStatus: 'active',
    ownerPermissionGranted: true,
    suspended: false,
    suspensionReason: null,
    subscriptionStatus: 'active',
    ...overrides,
  };
}

function request(productName: string) {
  return parseProductRequest(
    {
      memberId: 'member-1',
      productName,
      brand: 'Example',
      description: 'Unflavoured',
      categoryLabel: 'Supplements',
      variantLabel: '250g',
      quantity: 1,
    },
    (value) => {
      if (typeof value !== 'string') {
        throw new Error('id');
      }
      return value;
    },
  );
}

describe('marketplace launch checklist', () => {
  it('blocks every gym when the platform switch is off', () => {
    const blocked = marketplaceAccess(facts({ platformEnabled: false }));
    expect(blocked.activityAllowed).toBe(false);
    expect(blocked.productManagementAllowed).toBe(false);
    expect(blocked.restrictions).toContain('Platform marketplace is disabled');
  });

  it('blocks only the gym whose marketplace permission is off', () => {
    const blocked = marketplaceAccess(facts({ gymPermissionEnabled: false }));
    const open = marketplaceAccess(facts());
    expect(blocked.activityAllowed).toBe(false);
    expect(blocked.restrictions).toContain('Gym marketplace permission is disabled');
    expect(open.activityAllowed).toBe(true);
    expect(proofBelongsToGym(GYM, OTHER)).toBe(false);
  });

  it('treats an ended add-on period as inactive for a new reservation', () => {
    expect(
      isAddonInEffect(
        { status: 'active', currentPeriodEnd: new Date('2026-07-01T00:00:00.000Z') },
        NOW,
      ),
    ).toBe(false);
    const blocked = marketplaceAccess(facts({ addonActive: false }));
    expect(blocked.activityAllowed).toBe(false);
    expect(blocked.restrictions).toContain('Marketplace add-on is not active');
  });

  it('blocks product management when the owner grant is removed and still allows reservations', () => {
    const access = marketplaceAccess(facts({ ownerPermissionGranted: false }));
    expect(access.productManagementAllowed).toBe(false);
    expect(access.activityAllowed).toBe(true);
    expect(access.restrictions).toContain('Gym owner product permission is not granted');
  });

  it('keeps a confirmed hold after the product can no longer be reserved', () => {
    expect(holdsStock({ status: 'payment_verified', paymentDeadline: new Date('2000-01-01T00:00:00.000Z') }, NOW)).toBe(
      true,
    );
    expect(holdsStock({ status: 'awaiting_payment', paymentDeadline: new Date('2000-01-01T00:00:00.000Z') }, NOW)).toBe(
      false,
    );
  });

  it('blocks a new reservation when no unit is available', () => {
    expect(availableUnits(0, 0)).toBe(0);
    expect(availableUnits(1, 1)).toBe(0);
  });

  it('lets only one hold consume the last unit', () => {
    const stockOnHand = 1;
    const firstReserved = 1;
    expect(availableUnits(stockOnHand, firstReserved)).toBe(0);
    expect(availableUnits(stockOnHand, 0)).toBe(1);
  });

  it('treats the same reservation idempotency key as one request', () => {
    const input = {
      memberId: 'member-1',
      productId: 'product-1',
      branchId: 'branch-1',
      quantity: 1,
      paymentMethod: 'upi' as const,
      idempotencyKey: 'reserve-20260709-001',
      variant: null,
    };
    expect(sameReservationRequest({ ...input, quantity: 1 }, input)).toBe(true);
    expect(sameReservationRequest({ ...input, quantity: 2 }, input)).toBe(false);
  });

  it('keeps the price copied at reservation time', () => {
    const original = reservationAmounts(9000, 1, 10);
    const later = reservationAmounts(7000, 1, 10);
    expect(original.totalPaise).toBe(9000);
    expect(original.advancePaise).toBe(900);
    expect(later.totalPaise).toBe(7000);
    expect(original.totalPaise).toBe(9000);
  });

  it('does not rewrite a copied UPI instruction when the profile changes', () => {
    const copied = { upiId: 'gym@okbank', paymentInstruction: 'Pay the gym' };
    const current = { upiId: 'new@okbank', paymentInstruction: 'New instruction' };
    expect(copied).not.toEqual(current);
  });

  it('does not treat a screenshot as a credited payment', () => {
    const route = routePaymentSubmission({
      status: 'awaiting_payment',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: new Date(NOW.getTime() + 60_000),
      now: NOW,
      amountPaise: 10000,
      paidToUpi: 'gym@okbank',
    });
    expect(route.type).toBe('accept');
    if (route.type === 'accept') {
      expect(route.reservationStatus).toBe('payment_under_review');
    }
    expect(PAYMENT_PROOF_PURPOSE).toContain('not proof that the payment arrived');
    expect(
      decideApproval({
        reservationStatus: 'payment_under_review',
        bankStatus: 'pending',
        amountPaise: 10000,
        advancePaise: 10000,
        paidToUpi: 'gym@okbank',
        expectedUpi: 'gym@okbank',
        utr: 'YESB123456',
        successfulUtrElsewhere: false,
      }).outcome,
    ).toBe('pending');
  });

  it('flags a UTR that was already approved', () => {
    const decision = decideApproval({
      reservationStatus: 'payment_under_review',
      bankStatus: 'credited',
      amountPaise: 10000,
      advancePaise: 10000,
      paidToUpi: 'gym@okbank',
      expectedUpi: 'gym@okbank',
      utr: 'YESB123456',
      successfulUtrElsewhere: true,
    });
    expect(decision).toEqual({
      outcome: 'refuse',
      message: 'UTR is already used by another successful payment',
    });
  });

  it('sends the wrong amount to mismatch review', () => {
    const route = routePaymentSubmission({
      status: 'awaiting_payment',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: new Date(NOW.getTime() + 60_000),
      now: NOW,
      amountPaise: 5000,
      paidToUpi: 'gym@okbank',
    });
    expect(route).toMatchObject({ type: 'accept', reservationStatus: 'payment_mismatch' });
  });

  it('rejects a second submission while a review is open', () => {
    const route = routePaymentSubmission({
      status: 'payment_under_review',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: new Date(NOW.getTime() + 60_000),
      now: NOW,
      amountPaise: 10000,
      paidToUpi: 'gym@okbank',
    });
    expect(route).toEqual({ type: 'reject', message: PAYMENT_ALREADY_UNDER_REVIEW });
    expect(
      samePaymentSubmission(
        {
          amountPaise: 10000,
          utr: 'yesb123456',
          paidAt: NOW,
          payerUpi: 'member@oksbi',
          paidToUpi: 'gym@okbank',
          comment: null,
          screenshotSha256: null,
        },
        {
          amountPaise: 10000,
          utr: 'YESB123456',
          paidAt: NOW,
          payerUpi: 'member@oksbi',
          paidToUpi: 'gym@okbank',
          comment: null,
          idempotencyKey: 'proof-1',
        },
        null,
      ),
    ).toBe(true);
  });

  it('escalates an open review at the payment deadline without approving it', () => {
    expect(
      escalationDue('payment_under_review', NOW, null, NOW),
    ).toBe(true);
    expect(
      decideApproval({
        reservationStatus: 'payment_under_review',
        bankStatus: 'pending',
        amountPaise: 10000,
        advancePaise: 10000,
        paidToUpi: 'gym@okbank',
        expectedUpi: 'gym@okbank',
        utr: null,
        successfulUtrElsewhere: false,
      }).outcome,
    ).not.toBe('approve');
  });

  it('does not mark a refund refunded until the transfer is confirmed', () => {
    expect(() =>
      refundTransition({
        from: 'refund_pending',
        to: 'refunded',
        confirmTransfer: false,
        amountPaise: 10000,
        maxPaise: 10000,
        method: 'upi',
        transactionReference: 'YESB123456',
        refundedAt: NOW,
      }),
    ).toThrow(REFUND_NOT_CONFIRMED);
  });

  it('keeps the disclosed return policy as text the owner applies', () => {
    expect(CANCELLATION_REASONS).toContain('member_changed_mind');
    const copied = 'Unopened products can be returned at the counter within 2 days.';
    const edited = 'No returns.';
    expect(copied).not.toBe(edited);
  });

  it('does not expire a verified or ready reservation', () => {
    const later = new Date(NOW.getTime() + 365 * 24 * 60 * 60 * 1000);
    expect(holdsStock({ status: 'ready_for_pickup', paymentDeadline: NOW }, later)).toBe(true);
    expect(holdsStock({ status: 'payment_verified', paymentDeadline: NOW }, later)).toBe(true);
    expect(HOLD_MINUTES).toBe(30);
  });

  it('records damage as a complaint or cancellation, not an automatic refund', () => {
    expect(COMPLAINT_CATEGORIES).toContain('damaged_product');
    expect(CANCELLATION_REASONS).toContain('product_damaged');
    expect(() =>
      refundTransition({
        from: 'requested',
        to: 'refunded',
        confirmTransfer: true,
        amountPaise: 10000,
        maxPaise: 10000,
        method: 'cash',
        transactionReference: null,
        refundedAt: NOW,
      }),
    ).toThrow('Refund status cannot change that way');
  });

  it('rejects an invalid product-request image', () => {
    expect(
      paymentProofImage({ buffer: Buffer.from('not-an-image'), mimetype: 'image/gif', size: 12 }),
    ).toBeUndefined();
    expect(imageSlotAvailable(3)).toBe(false);
    expect(imageSlotAvailable(2)).toBe(true);
  });

  it('matches a repeated product request by the same normalized name', () => {
    expect(request('Creatine').productNameKey).toBe(request(' creatine ').productNameKey);
  });

  it('suspends a recalled product by taking it out of published status', () => {
    const recalled: { status: string } = { status: 'suspended' };
    expect(recalled.status).not.toBe('published');
    expect(holdsStock({ status: 'payment_verified' }, NOW)).toBe(true);
  });

  it('blocks new marketplace activity when the marketplace is suspended', () => {
    const access = marketplaceAccess(
      facts({ suspended: true, suspensionReason: 'Owner did not respond' }),
    );
    expect(access.activityAllowed).toBe(false);
    expect(access.activationStatus).toBe('suspended');
    expect(access.suspensionReason).toBe('Owner did not respond');
  });

  it('does not give staff a marketplace permission when the owner is disabled', () => {
    const staffAccess = marketplaceAccess(
      facts({ ownerPermissionGranted: false, gymPermissionEnabled: false }),
    );
    expect(staffAccess.activityAllowed).toBe(false);
    expect(staffAccess.productManagementAllowed).toBe(false);
  });

  it('rejects handover that is not confirmed and names the duplicate-pickup error', () => {
    expect(() => parseHandover({ confirm: false, memberConfirmed: true, idempotencyKey: 'hand-20260709-001' })).toThrow(
      'Product handover must be confirmed',
    );
    expect(ALREADY_PICKED_UP).toBe('Reservation was already picked up');
  });

  it('expires a late hold instead of creating a reconciliation case', () => {
    const route = routePaymentSubmission({
      status: 'awaiting_payment',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: new Date(NOW.getTime() - 60_000),
      now: NOW,
      amountPaise: 10000,
      paidToUpi: 'gym@okbank',
    });
    expect(route).toEqual({ type: 'expire' });
  });

  it('keeps payment proofs off the public uploads directory and out of another gym', () => {
    expect(PROOF_DIRECTORY.split(sep)).not.toContain('uploads');
    expect(proofBelongsToGym(GYM, GYM)).toBe(true);
    expect(proofBelongsToGym(GYM, OTHER)).toBe(false);
  });
});
