import { BadRequestException } from '@nestjs/common';

export const FINANCE_FILTER_INVALID = 'Finance filter is not valid';
export const FINANCE_RANGE_INVALID = 'Finance range is not valid';
export const EXPENSE_VALUES_INVALID = 'Expense values are not valid';

const DAY = /^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$/;
const NOT_ONLY_WHITESPACE = /[^ \t\r\n]/;
const MAX_INT = 2_147_483_647;

export interface FinanceRange {
  from: Date;
  toExclusive: Date;
  toDay: string;
}

export interface ExpenseInput {
  category: string;
  amountPaise: number;
  paidOn: Date;
  notes: string | null;
}

/** The stored whole number is 100 times the rupee amount. Callers only see rupees. */
export function inRupees(stored: number): number {
  return stored / 100;
}

export function storedFromRupees(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  const stored = Math.round(value * 100);
  if (Math.abs(value * 100 - stored) > 0.000_001 || stored < 1 || stored > MAX_INT) {
    return undefined;
  }
  return stored;
}

export function parseFinanceRange(from: unknown, to: unknown): FinanceRange {
  if (!isDay(from) || !isDay(to) || from > to) {
    throw new BadRequestException(FINANCE_RANGE_INVALID);
  }
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (
    !sameDay(start, from) ||
    !sameDay(end, to) ||
    (end.getTime() - start.getTime()) / 86_400_000 + 1 > 366
  ) {
    throw new BadRequestException(FINANCE_RANGE_INVALID);
  }
  const toExclusive = new Date(end.getTime() + 86_400_000);
  return { from: start, toExclusive, toDay: to };
}

export function parseExpense(body: object): ExpenseInput {
  const record = body as Record<string, unknown>;
  if (
    typeof record.category !== 'string' ||
    record.category.length < 1 ||
    record.category.length > 64 ||
    !NOT_ONLY_WHITESPACE.test(record.category) ||
    storedFromRupees(record.amount) === undefined ||
    !isDay(record.paidOn)
  ) {
    throw new BadRequestException(EXPENSE_VALUES_INVALID);
  }
  const paidOn = new Date(`${record.paidOn}T00:00:00.000Z`);
  if (!sameDay(paidOn, record.paidOn)) {
    throw new BadRequestException(EXPENSE_VALUES_INVALID);
  }
  let notes: string | null = null;
  if (record.notes !== undefined && record.notes !== null) {
    if (typeof record.notes !== 'string' || record.notes.length > 500) {
      throw new BadRequestException(EXPENSE_VALUES_INVALID);
    }
    notes = record.notes;
  }
  return {
    category: record.category,
    amountPaise: storedFromRupees(record.amount)!,
    paidOn,
    notes,
  };
}

export function unpaidGap(listPrice: number, amountReceived: number): number {
  return Math.max(0, listPrice - amountReceived);
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && DAY.test(value);
}

function sameDay(date: Date, day: string): boolean {
  return date.toISOString().slice(0, 10) === day;
}
