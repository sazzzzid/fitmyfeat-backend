import { BadRequestException } from '@nestjs/common';
import { FINANCE_FILTER_INVALID } from '../../gym/finance/public.js';

export const SETTLEMENT_MONTH_INVALID = 'Settlement month is not valid';

const MONTH = /^[0-9]{4}-(?:0[1-9]|1[0-2])$/;

export const CHARGE_STATUSES = ['paid', 'failed', 'refunded'] as const;
export type ChargeStatusName = (typeof CHARGE_STATUSES)[number];

export function commissionPaise(amountPaise: number, percent: number): number {
  return Math.floor((amountPaise * percent) / 100);
}

export function parseChargeStatus(status: unknown): ChargeStatusName | undefined {
  if (status === undefined) {
    return undefined;
  }
  if (
    typeof status === 'string' &&
    (CHARGE_STATUSES as readonly string[]).includes(status)
  ) {
    return status as ChargeStatusName;
  }
  throw new BadRequestException(FINANCE_FILTER_INVALID);
}

export function parseSettlementMonth(
  month: unknown,
  now: Date,
): { month: string; start: Date; end: Date } {
  if (typeof month !== 'string' || !MONTH.test(month)) {
    throw new BadRequestException(SETTLEMENT_MONTH_INVALID);
  }
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1));
  if (start.getUTCMonth() !== monthIndex) {
    throw new BadRequestException(SETTLEMENT_MONTH_INVALID);
  }
  const current = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  if (month > current) {
    throw new BadRequestException(SETTLEMENT_MONTH_INVALID);
  }
  return {
    month,
    start,
    end: new Date(Date.UTC(year, monthIndex + 1, 1)),
  };
}
