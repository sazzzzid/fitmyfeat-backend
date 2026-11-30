import { describe, expect, it } from 'vitest';
import { attendanceSummary, isDuplicate, parseDay } from './attendance-rules.js';

describe('attendance rules', () => {
  const now = new Date('2026-11-29T12:00:00.000Z');

  it('counts distinct members for today and the month', () => {
    const summary = attendanceSummary(
      [
        { memberId: 'a', checkedInAt: new Date('2026-11-29T01:00:00.000Z') },
        { memberId: 'a', checkedInAt: new Date('2026-11-29T08:00:00.000Z') },
        { memberId: 'b', checkedInAt: new Date('2026-11-28T08:00:00.000Z') },
      ],
      now,
    );
    expect(summary.recorded).toBe(true);
    expect(summary.today).toBe(1);
    expect(summary.month.find((day) => day.day === '2026-11-29')?.present).toBe(1);
    expect(summary.month.find((day) => day.day === '2026-11-28')?.present).toBe(1);
  });

  it('treats a second scan inside two minutes as a duplicate', () => {
    expect(isDuplicate(new Date('2026-11-29T11:59:00.000Z'), now)).toBe(true);
    expect(isDuplicate(new Date('2026-11-29T11:57:00.000Z'), now)).toBe(false);
    expect(() => parseDay('2026-02-31')).toThrow('Attendance values are not valid');
  });
});
