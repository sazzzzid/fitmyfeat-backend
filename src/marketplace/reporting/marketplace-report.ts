export const LOW_STOCK_UNITS = 2;

const CONFIRMED = new Set(['payment_verified', 'paid', 'ready_for_pickup', 'picked_up', 'fulfilled']);
const PENDING = new Set([
  'reserved',
  'awaiting_payment',
  'payment_under_review',
  'payment_mismatch',
  'reconciliation_required',
]);
const PROOF_QUEUE = new Set(['payment_under_review', 'payment_mismatch', 'reconciliation_required']);
const READY = new Set(['ready_for_pickup']);
const COMPLETED = new Set(['picked_up', 'fulfilled']);
const OPEN_BALANCE = new Set(['payment_verified', 'paid', 'ready_for_pickup']);

export interface MoneyReservation {
  id: string;
  status: string;
  totalPaise: number;
  advancePaise: number;
  remainingPaise: number;
}

export interface MoneyPayment {
  reservationId: string;
  kind: string;
  amountPaise: number;
}

export function separateMoney(reservations: readonly MoneyReservation[], payments: readonly MoneyPayment[]) {
  let advanceVerifiedPaise = 0;
  let balanceCollectedPaise = 0;
  let saleValuePaise = 0;
  let outstandingBalancePaise = 0;
  for (const reservation of reservations) {
    if (!CONFIRMED.has(reservation.status)) {
      continue;
    }
    saleValuePaise += reservation.totalPaise;
    const own = payments.filter((row) => row.reservationId === reservation.id);
    const advance = own.find((row) => row.kind === 'advance');
    advanceVerifiedPaise += advance ? advance.amountPaise : reservation.advancePaise;
    const balance = own.filter((row) => row.kind === 'balance').reduce((sum, row) => sum + row.amountPaise, 0);
    balanceCollectedPaise += balance;
    if (OPEN_BALANCE.has(reservation.status)) {
      outstandingBalancePaise += Math.max(0, reservation.remainingPaise - balance);
    }
  }
  return { advanceVerifiedPaise, balanceCollectedPaise, saleValuePaise, outstandingBalancePaise };
}

export function reservationBuckets(statuses: readonly string[]) {
  return {
    pendingReservations: statuses.filter((status) => PENDING.has(status)).length,
    proofsAwaitingVerification: statuses.filter((status) => PROOF_QUEUE.has(status)).length,
    readyForPickup: statuses.filter((status) => READY.has(status)).length,
    completedPickups: statuses.filter((status) => COMPLETED.has(status)).length,
    confirmedReservations: statuses.filter((status) => status === 'payment_verified' || status === 'paid').length,
    cancelledReservations: statuses.filter((status) => status === 'cancelled').length,
  };
}

export function entityTypeFor(action: string, stored: string | null): string {
  if (stored) {
    return stored;
  }
  if (action.startsWith('payment_') || action.startsWith('seller_reconciliation')) {
    return 'payment';
  }
  if (action.startsWith('seller_') || action.includes('upi')) {
    return 'seller_profile';
  }
  if (action.startsWith('product_request')) {
    return 'product_request';
  }
  if (action.startsWith('product_') || action.startsWith('stock_') || action === 'inventory_adjusted') {
    return action.startsWith('stock_') || action === 'inventory_adjusted' ? 'inventory' : 'product';
  }
  if (action.startsWith('complaint')) {
    return 'complaint';
  }
  if (action.startsWith('refund') || action.startsWith('cancellation') || action.startsWith('pickup') || action.startsWith('balance')) {
    return action.startsWith('refund') ? 'refund' : action.startsWith('pickup') || action.startsWith('balance') ? 'pickup' : 'reservation';
  }
  if (action.includes('addon') || action.includes('subscription')) {
    return 'subscription';
  }
  if (action.includes('reservation')) {
    return 'reservation';
  }
  return 'marketplace';
}
