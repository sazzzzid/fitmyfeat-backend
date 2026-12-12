import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_TOO_COMMON,
  PASSWORD_TOO_SHORT,
  commonPasswordList,
  isAcceptedRegistrationPassword,
  passwordPolicyError,
} from './password.js';

describe('registration password helper', () => {
  it('counts spaces and does not strip them', () => {
    expect(isAcceptedRegistrationPassword('')).toBe(false);
    expect(isAcceptedRegistrationPassword(' ')).toBe(true);
    expect(isAcceptedRegistrationPassword('a'.repeat(128))).toBe(true);
    expect(isAcceptedRegistrationPassword(' '.repeat(128))).toBe(true);
    expect(isAcceptedRegistrationPassword('a'.repeat(129))).toBe(false);
    expect(isAcceptedRegistrationPassword(` ${'a'.repeat(128)}`)).toBe(false);
  });
});

describe('password policy (BE-P0-02)', () => {
  it('loads the bundled list of the 10,000 most common passwords', () => {
    const list = commonPasswordList();
    expect(list.size).toBeGreaterThan(9_900);
    expect(list.has('password123')).toBe(true);
  });

  it('requires at least 10 characters and counts spaces', () => {
    expect(passwordPolicyError('abc')).toBe(PASSWORD_TOO_SHORT);
    expect(passwordPolicyError('a'.repeat(9))).toBe(PASSWORD_TOO_SHORT);
    expect(passwordPolicyError(' '.repeat(9))).toBe(PASSWORD_TOO_SHORT);
    expect(passwordPolicyError('quiet-lantern')).toBeNull();
    expect(passwordPolicyError(`   ${'x'.repeat(4)}   `)).toBeNull();
  });

  it('rejects a common password in any letter case', () => {
    expect(passwordPolicyError('password123')).toBe(PASSWORD_TOO_COMMON);
    expect(passwordPolicyError('PASSWORD123')).toBe(PASSWORD_TOO_COMMON);
    expect(passwordPolicyError('1234567890')).toBe(PASSWORD_TOO_COMMON);
  });

  it('rejects the email address or its local part', () => {
    expect(passwordPolicyError('fitness.owner', 'Fitness.Owner@gym.test')).toBe(
      PASSWORD_TOO_COMMON,
    );
    expect(passwordPolicyError('ab@gym.test', 'ab@gym.test')).toBe(
      PASSWORD_TOO_COMMON,
    );
    expect(
      passwordPolicyError('fitness.owner!', 'fitness.owner@gym.test'),
    ).toBeNull();
    expect(passwordPolicyError('fitness.owner')).toBeNull();
  });

  it('has no composition rules: any long, uncommon string passes', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 10, maxLength: 128, unit: 'grapheme' }),
        (value) => {
          fc.pre(
            value.length >= 10 &&
              !commonPasswordList().has(value.toLowerCase()),
          );
          expect(passwordPolicyError(value)).toBeNull();
        },
      ),
    );
  });
});
