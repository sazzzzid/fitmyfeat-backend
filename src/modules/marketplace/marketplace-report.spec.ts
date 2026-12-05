import { describe, expect, it } from 'vitest';
import { entityTypeFor, reservationBuckets, separateMoney } from './marketplace-report.js';

describe('marketplace reports', () => {
  it('reports the advance, the balance, and the product total separately', () => {
    const money = separateMoney(
      [
        { id: 'one', status: 'picked_up', totalPaise: 100000, advancePaise: 10000, remainingPaise: 90000 },
        { id: 'two', status: 'ready_for_pickup', totalPaise: 50000, advancePaise: 5000, remainingPaise: 45000 },
        { id: 'three', status: 'awaiting_payment', totalPaise: 20000, advancePaise: 2000, remainingPaise: 18000 },
      ],
      [
        { reservationId: 'one', kind: 'advance', amountPaise: 10000 },
        { reservationId: 'one', kind: 'balance', amountPaise: 40000 },
        { reservationId: 'one', kind: 'balance', amountPaise: 50000 },
        { reservationId: 'two', kind: 'advance', amountPaise: 5000 },
        { reservationId: 'two', kind: 'balance', amountPaise: 20000 },
      ],
    );
    expect(money.advanceVerifiedPaise).toBe(15000);
    expect(money.balanceCollectedPaise).toBe(110000);
    expect(money.saleValuePaise).toBe(150000);
    expect(money.outstandingBalancePaise).toBe(25000);
    expect(money.saleValuePaise).not.toBe(money.advanceVerifiedPaise + money.balanceCollectedPaise);
  });

  it('does not count an unpaid reservation as a verified payment', () => {
    const buckets = reservationBuckets(['awaiting_payment', 'payment_under_review', 'payment_verified', 'picked_up', 'cancelled']);
    expect(buckets.pendingReservations).toBe(2);
    expect(buckets.proofsAwaitingVerification).toBe(1);
    expect(buckets.confirmedReservations).toBe(1);
    expect(buckets.completedPickups).toBe(1);
    expect(buckets.cancelledReservations).toBe(1);
  });

  it('keeps an older audit action readable without stored entity columns', () => {
    expect(entityTypeFor('seller_profile_saved', null)).toBe('seller_profile');
    expect(entityTypeFor('payment_approved', null)).toBe('payment');
    expect(entityTypeFor('product_edited', 'product')).toBe('product');
  });
});
