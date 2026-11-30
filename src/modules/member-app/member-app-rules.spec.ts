import { describe, expect, it } from 'vitest';
import { parseBranding, parseModules } from './member-app-rules.js';

describe('member app rules', () => {
  it('stores a lowercase color and rejects an empty module update', () => {
    expect(parseBranding({ primaryColor: '#AABBCC' })).toEqual({ primaryColor: '#aabbcc' });
    expect(() => parseModules({})).toThrow('Member app values are not valid');
  });
});
