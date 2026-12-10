import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseOptionalDayRange,
  searchNeedle,
  type DayRange,
} from '../../shared/http/pagination/list-query.js';
import { FINANCE_FILTER_INVALID } from './finance-values.js';

export const CURSOR_INVALID = 'Invalid cursor';

export const TRANSACTION_KINDS = ['income', 'expense'] as const;
export const TRANSACTION_METHODS = ['cash', 'upi', 'card'] as const;
export const TRANSACTION_SORTS = ['newest', 'oldest', 'amount'] as const;

export type TransactionKind = (typeof TRANSACTION_KINDS)[number];
export type TransactionMethod = (typeof TRANSACTION_METHODS)[number];
export type TransactionSort = (typeof TRANSACTION_SORTS)[number];

export interface TransactionFilters {
  kind: TransactionKind | undefined;
  method: TransactionMethod | undefined;
  needle: string | undefined;
  sort: TransactionSort;
  range: DayRange | undefined;
}

/** The last row's position in the sort. Kind breaks ties because ids are only unique within a kind. */
export interface TransactionKey {
  paidOn: string;
  createdAt: string;
  id: string;
  kind: TransactionKind;
  amountPaise: number;
}

const DAY = /^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$/;
const CURSOR_TEXT = /^[A-Za-z0-9_-]+$/;
const CURSOR_VERSION = 1;

export function parseTransactionFilters(query: {
  kind?: unknown;
  method?: unknown;
  q?: unknown;
  sort?: unknown;
  from?: unknown;
  to?: unknown;
}): TransactionFilters {
  return {
    kind: oneOf(query.kind, TRANSACTION_KINDS),
    method: oneOf(query.method, TRANSACTION_METHODS),
    needle: searchNeedle(query.q),
    sort: oneOf(query.sort, TRANSACTION_SORTS) ?? 'newest',
    range: parseOptionalDayRange(query.from, query.to),
  };
}

export function encodeTransactionCursor(filters: TransactionFilters, key: TransactionKey): string {
  const body = { v: CURSOR_VERSION, s: filters.sort, f: fingerprint(filters), k: key };
  return Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
}

export function decodeTransactionCursor(cursor: string, filters: TransactionFilters): TransactionKey {
  if (!CURSOR_TEXT.test(cursor)) {
    throw invalidCursor();
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    (body as { v?: unknown }).v !== CURSOR_VERSION ||
    (body as { s?: unknown }).s !== filters.sort ||
    (body as { f?: unknown }).f !== fingerprint(filters)
  ) {
    throw invalidCursor();
  }
  const key = readKey((body as { k?: unknown }).k);
  if (!key) {
    throw invalidCursor();
  }
  return key;
}

function readKey(value: unknown): TransactionKey | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const { paidOn, createdAt, id, kind, amountPaise } = value as Record<string, unknown>;
  if (
    typeof paidOn !== 'string' ||
    !DAY.test(paidOn) ||
    new Date(`${paidOn}T00:00:00.000Z`).toISOString().slice(0, 10) !== paidOn ||
    typeof createdAt !== 'string' ||
    Number.isNaN(Date.parse(createdAt)) ||
    new Date(createdAt).toISOString() !== createdAt ||
    typeof id !== 'string' ||
    !isUUID(id) ||
    !(TRANSACTION_KINDS as readonly unknown[]).includes(kind) ||
    typeof amountPaise !== 'number' ||
    !Number.isInteger(amountPaise)
  ) {
    return undefined;
  }
  return { paidOn, createdAt, id, kind: kind as TransactionKind, amountPaise };
}

function fingerprint(filters: TransactionFilters): string {
  const scope = [
    filters.kind ?? null,
    filters.method ?? null,
    filters.needle ?? null,
    filters.range?.from ?? null,
    filters.range?.to ?? null,
  ];
  return createHash('sha256').update(JSON.stringify(scope)).digest('base64url').slice(0, 22);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new BadRequestException(FINANCE_FILTER_INVALID);
}

function invalidCursor(): BadRequestException {
  return new BadRequestException(CURSOR_INVALID);
}
