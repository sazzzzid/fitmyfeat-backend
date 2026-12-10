import { describe, expect, it } from 'vitest';
import { parseCoupon, parsePoints } from './marketing-rules.js';

describe('marketing rules', () => {
  it('stores an uppercase coupon and rejects a zero point change', () => {
    expect(parseCoupon({ code: 'save10', percentOff: 15 }).code).toBe('SAVE10');
    expect(() => parsePoints({ points: 0 })).toThrow('Marketing values are not valid');
  });
});
