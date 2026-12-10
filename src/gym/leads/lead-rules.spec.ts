import { describe, expect, it } from 'vitest';
import { conversionReport, leadOverview, parseLead } from './lead-rules.js';

describe('lead rules', () => {
  it('counts open enquiries and converted leads', () => {
    expect(leadOverview(['new', 'converted', 'lost'])).toEqual({
      recorded: true,
      enquiries: 1,
      conversions: 1,
    });
  });

  it('rejects a website enquiry without a subdomain label', () => {
    expect(() => parseLead({ fullName: 'Asha', contact: '555', subdomain: 'Asha Gym' }, true))
      .toThrow('Lead values are not valid');
    expect(conversionReport([{ stage: 'converted', source: 'walk_in' }]).conversionPercent).toBe(100);
  });
});
