import { describe, expect, it } from 'vitest';
import { retention } from './reports-rules.js';

describe('report retention', () => {
  it('counts members who have not left', () => {
    expect(retention(4, 1)).toEqual({ total: 4, retained: 3, left: 1, retentionPercent: 75 });
    expect(retention(0, 0).retentionPercent).toBe(0);
  });
});
