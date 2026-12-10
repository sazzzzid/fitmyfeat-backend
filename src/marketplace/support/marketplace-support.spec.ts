import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  cancellationTransition,
  complaintTransition,
  escalationDue,
  imageSlotAvailable,
  MAX_SUPPORT_IMAGES,
  parseProductRequest,
  refundTransition,
  requestTransition,
} from './marketplace-support.js';

const memberId = '77777777-7777-4777-8777-777777777777';

describe('marketplace support rules', () => {
  it('accepts a text-only product request and does not treat it as an order', () => {
    const request = parseProductRequest(
      {
        memberId,
        productName: 'Whey Protein',
        brand: 'Ace',
        description: '1kg chocolate',
        categoryLabel: 'Supplement',
        variantLabel: '1kg',
        quantity: 2,
      },
      (value) => {
        if (value !== memberId) {
          throw new BadRequestException('bad');
        }
        return memberId;
      },
    );
    expect(request.budgetPaise).toBeNull();
    expect(request.productNameKey).toBe('whey protein');
    expect(() => requestTransition('submitted', 'product_available', null)).toThrow(REQUEST_MESSAGE);
  });

  it('requires a reason to reject, mark unavailable, or close', () => {
    expect(() => requestTransition('in_review', 'not_available', null)).toThrow('A reason is required');
    expect(() => requestTransition('in_review', 'rejected', null)).toThrow('A reason is required');
    expect(() => requestTransition('submitted', 'closed', 'Duplicate')).not.toThrow();
    expect(() => requestTransition('not_available', 'product_available', null)).not.toThrow();
  });

  it('limits images to three and escalates an ignored request after seven days', () => {
    expect(imageSlotAvailable(2)).toBe(true);
    expect(imageSlotAvailable(MAX_SUPPORT_IMAGES)).toBe(false);
    const now = new Date('2026-06-08T00:00:00.000Z');
    const old = new Date('2026-06-01T00:00:00.000Z');
    expect(escalationDue('submitted', old, null, now, ['submitted', 'in_review'])).toBe(true);
    expect(escalationDue('submitted', now, null, now, ['submitted'])).toBe(false);
    expect(escalationDue('closed', old, null, now, ['submitted'])).toBe(false);
  });

  it('approves a cancellation without recording the refund as sent', () => {
    expect(() => cancellationTransition('requested', 'approved', null)).not.toThrow();
    expect(() => cancellationTransition('in_review', 'rejected', null)).toThrow('A reason is required');
    expect(() =>
      refundTransition({
        from: 'refund_pending',
        to: 'refunded',
        confirmTransfer: false,
        amountPaise: 10000,
        maxPaise: 10000,
        method: 'upi',
        transactionReference: '123456789012',
        refundedAt: new Date(),
      }),
    ).toThrow('Refund must be confirmed after the transfer');
    expect(() =>
      refundTransition({
        from: 'refund_pending',
        to: 'refunded',
        confirmTransfer: true,
        amountPaise: 10000,
        maxPaise: 10000,
        method: 'upi',
        transactionReference: '123456789012',
        refundedAt: new Date(),
      }),
    ).not.toThrow();
    expect(() =>
      refundTransition({
        from: 'requested',
        to: 'approved',
        confirmTransfer: false,
        amountPaise: 20000,
        maxPaise: 10000,
        method: null,
        transactionReference: null,
        refundedAt: null,
      }),
    ).toThrow('Refund amount is not valid');
  });

  it('lets platform support resolve a complaint only with resolution notes', () => {
    expect(() => complaintTransition('investigating', 'resolved', null)).toThrow('Resolution notes are required');
    expect(() => complaintTransition('investigating', 'resolved', 'Refund was paid outside the app')).not.toThrow();
    expect(() => complaintTransition('submitted', 'resolved', 'too soon')).toThrow('Complaint status cannot change');
  });
});

const REQUEST_MESSAGE = 'Product request status cannot change that way';
