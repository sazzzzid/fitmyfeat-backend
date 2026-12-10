import { describe, expect, it } from 'vitest';
import { addDays, memberStatusCounts, reportedStatus, unfreezeEnd } from './membership-state.js';

const start = new Date('2026-11-22T10:00:00.000Z');

describe('membership clock', () => {
  it('adds whole 24-hour days', () => {
    expect(addDays(start, 30).toISOString()).toBe('2026-12-22T10:00:00.000Z');
  });

  it('reports expiringSoon while the end is inside seven days', () => {
    const now = new Date('2026-11-22T10:00:00.000Z');
    const row = {
      status: 'active' as const,
      currentPeriodStart: start,
      currentPeriodEnd: addDays(now, 7),
      frozenAt: null,
    };
    expect(reportedStatus(row, now)).toBe('expiringSoon');
    expect(reportedStatus({ ...row, currentPeriodEnd: addDays(now, 7) }, new Date(now.getTime() + 1))).toBe('expiringSoon');
    expect(reportedStatus({ ...row, currentPeriodEnd: addDays(now, 8) }, now)).toBe('active');
    expect(reportedStatus({ ...row, currentPeriodEnd: now }, now)).toBe('expired');
  });

  it('reports frozen after the stored end has passed', () => {
    const end = new Date('2026-11-23T10:00:00.000Z');
    expect(
      reportedStatus(
        {
          status: 'frozen',
          currentPeriodStart: start,
          currentPeriodEnd: end,
          frozenAt: start,
        },
        new Date('2026-12-01T10:00:00.000Z'),
      ),
    ).toBe('frozen');
  });

  it('moves the end forward by the frozen duration', () => {
    const end = addDays(start, 10);
    const frozenAt = addDays(start, 2);
    const now = addDays(frozenAt, 5);
    expect(
      unfreezeEnd(
        {
          status: 'frozen',
          currentPeriodStart: start,
          currentPeriodEnd: end,
          frozenAt,
        },
        now,
      ).toISOString(),
    ).toBe(addDays(end, 5).toISOString());
  });
});

describe('member status counts', () => {
  const now = new Date('2026-11-22T10:00:00.000Z');

  function clock(status: 'active' | 'frozen', daysUntilEnd: number): {
    status: 'active' | 'frozen';
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    frozenAt: Date | null;
  } {
    return {
      status,
      currentPeriodStart: addDays(now, -30),
      currentPeriodEnd: new Date(now.getTime() + daysUntilEnd * 86_400_000),
      frozenAt: status === 'frozen' ? now : null,
    };
  }

  it('separates the roster from members who have left', () => {
    const counts = memberStatusCounts(
      [
        { leftAt: null, membership: clock('active', 8) },
        { leftAt: null, membership: clock('active', 7) },
        { leftAt: null, membership: clock('active', 0) },
        { leftAt: null, membership: clock('active', -1) },
        { leftAt: null, membership: clock('frozen', 1) },
        { leftAt: null, membership: clock('frozen', -10) },
        { leftAt: null, membership: null },
        { leftAt: now, membership: clock('active', 30) },
        { leftAt: now, membership: null },
      ],
      now,
    );
    expect(counts).toEqual({
      total: 7,
      active: 1,
      expiringSoon: 1,
      expired: 2,
      frozen: 2,
      none: 1,
      left: 2,
    });
    expect(counts.total).toBe(
      counts.active + counts.expiringSoon + counts.expired + counts.frozen + counts.none,
    );
    expect(memberStatusCounts([], now)).toEqual({
      total: 0,
      active: 0,
      expiringSoon: 0,
      expired: 0,
      frozen: 0,
      none: 0,
      left: 0,
    });
  });

  it('treats the exact end instant as expired and one millisecond inside seven days as expiring', () => {
    const endingNow = memberStatusCounts(
      [{ leftAt: null, membership: { ...clock('active', 0), currentPeriodEnd: now } }],
      now,
    );
    expect(endingNow.expired).toBe(1);
    expect(endingNow.expiringSoon).toBe(0);
    const justInside = memberStatusCounts(
      [{
        leftAt: null,
        membership: { ...clock('active', 7), currentPeriodEnd: new Date(now.getTime() + 7 * 86_400_000) },
      }],
      new Date(now.getTime() + 1),
    );
    expect(justInside.expiringSoon).toBe(1);
    expect(justInside.active).toBe(0);
  });
});
