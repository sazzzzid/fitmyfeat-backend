import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FINANCE_FILTER_INVALID } from './finance-values.js';
import {
  CURSOR_INVALID,
  decodeTransactionCursor,
  encodeTransactionCursor,
  parseTransactionFilters,
  type TransactionFilters,
  type TransactionKey,
} from './transaction-query.js';

const key: TransactionKey = {
  paidOn: '2026-11-20',
  createdAt: '2026-11-20T10:00:00.000Z',
  id: '3f2b8c1e-0d4a-4c3b-9a7e-5b6c7d8e9f01',
  kind: 'income',
  amountPaise: 1500,
};

function filters(overrides: Partial<Record<'kind' | 'method' | 'q' | 'sort' | 'from' | 'to', string>> = {}) {
  return parseTransactionFilters(overrides);
}

describe('parseTransactionFilters', () => {
  it('defaults to both kinds, no method, and newest first', () => {
    expect(filters()).toMatchObject({ kind: undefined, method: undefined, needle: undefined, sort: 'newest' });
  });

  it('trims and lowercases the search and ignores a blank one', () => {
    expect(filters({ q: '  Asha ' }).needle).toBe('asha');
    expect(filters({ q: '   ' }).needle).toBeUndefined();
  });

  it('rejects an unknown kind, method, or sort with the finance filter message', () => {
    for (const bad of [{ kind: 'refund' }, { method: 'cheque' }, { sort: 'largest' }]) {
      expect(() => filters(bad)).toThrow(new BadRequestException(FINANCE_FILTER_INVALID));
    }
  });

  it('rejects a bad or inverted day range with the shared query message', () => {
    expect(() => filters({ from: '2026-11-31', to: '2026-12-01' })).toThrow('Query is not valid');
    expect(() => filters({ from: '2026-11-02', to: '2026-11-01' })).toThrow('Query is not valid');
  });
});

describe('transaction cursor', () => {
  it('round-trips the last sort key for the same sort and filters', () => {
    const parsed = filters({ sort: 'amount', kind: 'income', q: 'asha' });
    const cursor = encodeTransactionCursor(parsed, key);
    expect(decodeTransactionCursor(cursor, parsed)).toEqual(key);
  });

  it('treats the same search typed differently as the same filter', () => {
    const cursor = encodeTransactionCursor(filters({ q: 'Asha' }), key);
    expect(decodeTransactionCursor(cursor, filters({ q: ' asha ' }))).toEqual(key);
  });

  it('rejects a cursor reused after any filter or the sort changes', () => {
    const original = filters({ kind: 'income', method: 'cash', q: 'asha', from: '2026-11-01', to: '2026-11-30' });
    const cursor = encodeTransactionCursor(original, key);
    const changed: TransactionFilters[] = [
      filters({ kind: 'expense', method: undefined, q: 'asha', from: '2026-11-01', to: '2026-11-30' }),
      filters({ kind: 'income', method: 'upi', q: 'asha', from: '2026-11-01', to: '2026-11-30' }),
      filters({ kind: 'income', method: 'cash', q: 'ria', from: '2026-11-01', to: '2026-11-30' }),
      filters({ kind: 'income', method: 'cash', q: 'asha', from: '2026-11-02', to: '2026-11-30' }),
      filters({ kind: 'income', method: 'cash', q: 'asha', from: '2026-11-01', to: '2026-11-29' }),
      filters({ kind: 'income', method: 'cash', q: 'asha', from: '2026-11-01', to: '2026-11-30', sort: 'oldest' }),
    ];
    for (const next of changed) {
      expect(() => decodeTransactionCursor(cursor, next)).toThrow(new BadRequestException(CURSOR_INVALID));
    }
  });

  it('rejects text that is not a cursor this endpoint issued', () => {
    const parsed = filters();
    const forged = Buffer.from(JSON.stringify({ v: 1, s: 'newest', f: 'x', k: key }), 'utf8').toString('base64url');
    for (const bad of ['', 'not a cursor', 'bm90LWpzb24', forged]) {
      expect(() => decodeTransactionCursor(bad, parsed)).toThrow(new BadRequestException(CURSOR_INVALID));
    }
  });

  it('rejects a cursor whose key fields were tampered with', () => {
    const parsed = filters();
    const cursor = encodeTransactionCursor(parsed, key);
    const body = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { k: Record<string, unknown> };
    for (const patch of [{ paidOn: '2026-13-01' }, { createdAt: 'yesterday' }, { id: 'abc' }, { kind: 'refund' }, { amountPaise: 1.5 }]) {
      const tampered = Buffer.from(JSON.stringify({ ...body, k: { ...body.k, ...patch } }), 'utf8').toString('base64url');
      expect(() => decodeTransactionCursor(tampered, parsed)).toThrow(new BadRequestException(CURSOR_INVALID));
    }
  });
});
