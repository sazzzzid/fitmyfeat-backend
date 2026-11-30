import { describe, expect, it } from 'vitest';
import { PLAN_INTERVALS, durationForInterval, parseExtensionDays, parsePlanInterval } from './membership-rules.js';
import { parseCreateProduct } from './member-values.js';

describe('membership plan rules', () => {
  it('maps monthly, quarterly, and yearly onto day counts', () => {
    expect(durationForInterval('monthly')).toBe(30);
    expect(PLAN_INTERVALS.quarterly).toBe(90);
    expect(parseCreateProduct({ name: 'Year', pricePaise: 100, planInterval: 'yearly' })).toMatchObject({
      durationDays: 365,
      planInterval: 'yearly',
    });
    expect(parsePlanInterval(undefined)).toBeUndefined();
  });

  it('rejects a mismatched duration and an extension outside 1 to 90 days', () => {
    expect(() => parseCreateProduct({
      name: 'Month',
      pricePaise: 100,
      planInterval: 'monthly',
      durationDays: 31,
    })).toThrow('Membership product values are not valid');
    expect(parseExtensionDays(7)).toBe(7);
    expect(() => parseExtensionDays(0)).toThrow('Membership values are not valid');
  });
});
