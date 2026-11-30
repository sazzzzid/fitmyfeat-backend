import { describe, expect, it } from 'vitest';
import { CONFIG_INVALID, branchAllowed, parseConfiguration } from './gym-configuration-rules.js';

describe('gym configuration rules', () => {
  it('accepts hours, colors, facilities, and custom settings', () => {
    expect(
      parseConfiguration({
        openingTime: '06:00',
        closingTime: '22:00',
        primaryColor: '#AABBCC',
        facilities: ['Free weights', 'Cardio'],
        settings: { shoe_rule: 'Required' },
      }),
    ).toMatchObject({
      openingTime: '06:00',
      primaryColor: '#aabbcc',
      facilities: ['Free weights', 'Cardio'],
      settings: { shoe_rule: 'Required' },
    });
  });

  it('rejects a bad color and enforces the branch limit', () => {
    expect(() => parseConfiguration({ primaryColor: 'red' })).toThrow(CONFIG_INVALID);
    expect(branchAllowed(0, 0)).toBe(false);
    expect(branchAllowed(1, 2)).toBe(true);
    expect(branchAllowed(4, null)).toBe(true);
  });
});
