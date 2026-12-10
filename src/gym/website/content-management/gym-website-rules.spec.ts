import { describe, expect, it } from 'vitest';
import { parseContent } from './gym-website-rules.js';

describe('gym website content', () => {
  it('stores a headline and rejects an empty update', () => {
    expect(parseContent({ headline: 'Train with us', seoTitle: 'Asha Gym' })).toMatchObject({
      headline: 'Train with us',
      seoTitle: 'Asha Gym',
    });
    expect(() => parseContent({})).toThrow('Website content is not valid');
  });
});
