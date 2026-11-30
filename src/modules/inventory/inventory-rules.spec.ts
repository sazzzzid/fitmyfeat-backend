import { describe, expect, it } from 'vitest';
import { parseDelta, parseEquipment } from './inventory-rules.js';

describe('inventory rules', () => {
  it('accepts a cardio machine and rejects a zero stock change', () => {
    expect(parseEquipment({ name: 'Treadmill', category: 'cardio' }, false).category).toBe('cardio');
    expect(() => parseDelta({ delta: 0, note: 'Count' })).toThrow('Inventory values are not valid');
  });
});
