import { describe, expect, it } from 'vitest';
import { parseProfile } from './staff-record-rules.js';

describe('staff record rules', () => {
  it('accepts a phone and a bio', () => {
    expect(parseProfile({ phone: '555-0100', bio: 'Strength coach' })).toEqual({
      phone: '555-0100',
      bio: 'Strength coach',
    });
  });

  it('rejects an empty profile', () => {
    expect(() => parseProfile({})).toThrow('Staff values are not valid');
  });
});
