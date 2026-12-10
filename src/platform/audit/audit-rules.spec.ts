import { describe, expect, it } from 'vitest';
import { AUDIT_INVALID, isRepeatedFailure, parseCategory, parseLoginResult } from './audit-rules.js';

describe('audit rules', () => {
  it('accepts the audit categories and login results', () => {
    expect(parseCategory(undefined)).toBe('admin');
    expect(parseCategory('support')).toBe('support');
    expect(parseLoginResult('invalid_credentials')).toBe('invalid_credentials');
    expect(isRepeatedFailure(5)).toBe(true);
    expect(isRepeatedFailure(4)).toBe(false);
  });

  it('rejects an unknown category', () => {
    expect(() => parseCategory('billing')).toThrow(AUDIT_INVALID);
  });
});
