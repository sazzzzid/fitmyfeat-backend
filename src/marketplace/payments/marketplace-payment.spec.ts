import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  decideApproval,
  escalationDue,
  parsePaymentSubmission,
  routePaymentSubmission,
  samePaymentSubmission,
  utrKey,
} from './marketplace-payment.js';
import { paymentProofImage, sellerImage } from '../sellers/marketplace-seller-files.js';

const now = new Date('2026-06-01T00:00:00.000Z');
const later = new Date('2026-06-01T00:30:00.000Z');
const earlier = new Date('2026-05-31T23:00:00.000Z');

const submission = {
  amountPaise: 10000,
  utr: '123456789012',
  paidAt: '2026-06-01T00:00:00.000Z',
  payerUpi: 'rahul@okaxis',
  paidToUpi: 'gym@okbank',
};

describe('manual UPI payment verification', () => {
  it('accepts a matching payment for review and does not approve it', () => {
    const route = routePaymentSubmission({
      status: 'awaiting_payment',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: later,
      now,
      amountPaise: 10000,
      paidToUpi: 'gym@okbank',
    });
    expect(route).toMatchObject({ type: 'accept', reservationStatus: 'payment_under_review', reviewState: 'under_review' });
    expect(route).not.toMatchObject({ reviewState: 'approved' });
  });

  it('allows a missing UTR and still does not approve it', () => {
    const parsed = parsePaymentSubmission({ ...submission, utr: '' }, now);
    expect(parsed.utr).toBeNull();
    const route = routePaymentSubmission({
      status: 'awaiting_payment',
      paymentMethod: 'upi',
      advancePaise: 10000,
      expectedUpi: 'gym@okbank',
      deadline: later,
      now,
      amountPaise: parsed.amountPaise,
      paidToUpi: parsed.paidToUpi,
    });
    expect(route).toMatchObject({ type: 'accept', reviewState: 'under_review' });
  });

  it('sends a different amount to mismatch review', () => {
    expect(
      routePaymentSubmission({
        status: 'awaiting_payment',
        paymentMethod: 'upi',
        advancePaise: 10000,
        expectedUpi: 'gym@okbank',
        deadline: later,
        now,
        amountPaise: 9000,
        paidToUpi: 'gym@okbank',
      }),
    ).toMatchObject({ type: 'accept', reservationStatus: 'payment_mismatch', reviewState: 'mismatch' });
  });

  it('opens reconciliation when the destination UPI id differs', () => {
    expect(
      routePaymentSubmission({
        status: 'awaiting_payment',
        paymentMethod: 'upi',
        advancePaise: 10000,
        expectedUpi: 'gym@okbank',
        deadline: later,
        now,
        amountPaise: 10000,
        paidToUpi: 'other@okbank',
      }),
    ).toMatchObject({
      type: 'accept',
      reservationStatus: 'reconciliation_required',
      reconciliationKind: 'wrong_account',
    });
  });

  it('records a second payment after confirmation without replacing the reservation fulfilment', () => {
    expect(
      routePaymentSubmission({
        status: 'picked_up',
        paymentMethod: 'upi',
        advancePaise: 10000,
        expectedUpi: 'gym@okbank',
        deadline: earlier,
        now,
        amountPaise: 10000,
        paidToUpi: 'gym@okbank',
      }),
    ).toMatchObject({
      type: 'accept',
      reservationStatus: 'picked_up',
      reviewState: 'duplicate_payment',
      keepReservationStatus: true,
    });
  });

  it('accepts corrected evidence after rejection only while the reservation is valid', () => {
    expect(
      routePaymentSubmission({
        status: 'payment_rejected',
        paymentMethod: 'upi',
        advancePaise: 10000,
        expectedUpi: 'gym@okbank',
        deadline: later,
        now,
        amountPaise: 10000,
        paidToUpi: 'gym@okbank',
      }),
    ).toMatchObject({ type: 'accept', reservationStatus: 'payment_under_review' });
    expect(
      routePaymentSubmission({
        status: 'payment_rejected',
        paymentMethod: 'upi',
        advancePaise: 10000,
        expectedUpi: 'gym@okbank',
        deadline: earlier,
        now,
        amountPaise: 10000,
        paidToUpi: 'gym@okbank',
      }),
    ).toEqual({ type: 'expire' });
  });

  it('does not approve a pending, failed, mismatched, or duplicate payment', () => {
    const base = {
      reservationStatus: 'payment_under_review',
      amountPaise: 10000,
      advancePaise: 10000,
      paidToUpi: 'gym@okbank',
      expectedUpi: 'gym@okbank',
      utr: '123456789012',
      successfulUtrElsewhere: false,
    };
    expect(decideApproval({ ...base, bankStatus: 'pending' })).toEqual({ outcome: 'pending' });
    expect(decideApproval({ ...base, bankStatus: 'failed' }).outcome).toBe('refuse');
    expect(decideApproval({ ...base, bankStatus: 'credited', amountPaise: 1 }).outcome).toBe('refuse');
    expect(decideApproval({ ...base, bankStatus: 'credited', paidToUpi: 'other@okbank' }).outcome).toBe('refuse');
    expect(decideApproval({ ...base, bankStatus: 'credited', successfulUtrElsewhere: true }).outcome).toBe('refuse');
    expect(decideApproval({ ...base, bankStatus: 'credited', utr: null })).toEqual({ outcome: 'approve' });
  });

  it('normalizes a UTR and treats the same idempotent submission as one attempt', () => {
    expect(utrKey('abc123456')).toBe('ABC123456');
    const parsed = parsePaymentSubmission(submission, now);
    expect(
      samePaymentSubmission(
        {
          amountPaise: 10000,
          utr: '123456789012',
          paidAt: new Date(submission.paidAt),
          payerUpi: 'rahul@okaxis',
          paidToUpi: 'gym@okbank',
          comment: null,
          screenshotSha256: null,
        },
        parsed,
        null,
      ),
    ).toBe(true);
  });

  it('rejects a banking secret and an invalid screenshot', () => {
    expect(() => parsePaymentSubmission({ ...submission, upiPin: '1234' }, now)).toThrow(BadRequestException);
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(8),
    ]);
    expect(paymentProofImage({ buffer: png, mimetype: 'image/png', size: png.length })?.contentType).toBe('image/png');
    expect(paymentProofImage({ buffer: png, mimetype: 'image/gif', size: png.length })).toBeUndefined();
    expect(paymentProofImage({ buffer: Buffer.from('GIF89a'), mimetype: 'image/png', size: 6 })).toBeUndefined();
    expect(sellerImage({ buffer: png, mimetype: 'image/png', size: 2_000_001 })).toBeUndefined();
    expect(paymentProofImage({ buffer: png, mimetype: 'image/png', size: 2_000_001 })?.contentType).toBe('image/png');
    expect(paymentProofImage({ buffer: png, mimetype: 'image/png', size: 5_000_001 })).toBeUndefined();
  });

  it('escalates an open review after the payment deadline without treating it as paid', () => {
    expect(escalationDue('payment_under_review', earlier, null, now)).toBe(true);
    expect(escalationDue('payment_under_review', later, null, now)).toBe(false);
    expect(escalationDue('payment_verified', earlier, null, now)).toBe(false);
    expect(escalationDue('payment_under_review', earlier, now, now)).toBe(false);
  });
});
