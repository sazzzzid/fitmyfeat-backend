import { describe, expect, it } from 'vitest';
import { overlaps, parseShifts } from './staff-record-rules.js';

describe('staff record rules', () => {
  it('accepts one shift per weekday and detects overlapping leave', () => {
    expect(parseShifts({ shifts: [{ weekday: 1, starts: '09:00', ends: '17:00' }] })).toEqual([
      { weekday: 1, starts: '09:00', ends: '17:00' },
    ]);
    expect(overlaps('2026-12-01', '2026-12-03', '2026-12-03', '2026-12-04')).toBe(true);
    expect(overlaps('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04')).toBe(false);
  });

  it('rejects a shift that ends before it starts', () => {
    expect(() => parseShifts({ shifts: [{ weekday: 1, starts: '17:00', ends: '09:00' }] })).toThrow(
      'Staff values are not valid',
    );
  });
});
