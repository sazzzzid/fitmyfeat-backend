import { describe, expect, it } from 'vitest';
import { parseSlots, upcomingClasses } from './class-rules.js';

describe('class rules', () => {
  it('rejects a slot that ends before it starts', () => {
    expect(() => parseSlots({ slots: [{ weekday: 1, starts: '18:00', ends: '17:00' }] })).toThrow('Class values are not valid');
  });

  it('lists the next class label inside seven days', () => {
    const now = new Date('2026-11-29T10:00:00.000Z');
    expect(upcomingClasses([{ name: 'Yoga', weekday: 1, starts: '06:00' }], now).upcoming).toEqual(['Yoga · 2026-11-30 06:00']);
  });
});
