import { describe, expect, it } from 'vitest';
import { addDays } from '../../memberships/membership-state.js';
import { memberOverview, renewalCounts, type OverviewMember } from './gym-overview-rules.js';

const now = new Date('2026-11-29T12:00:00.000Z');

function member(overrides: Partial<OverviewMember> = {}): OverviewMember {
  return {
    id: 'member-1',
    fullName: 'Asha',
    leftAt: null,
    createdAt: new Date('2026-11-20T00:00:00.000Z'),
    membership: {
      status: 'active',
      currentPeriodStart: new Date('2026-11-01T00:00:00.000Z'),
      currentPeriodEnd: addDays(now, 3),
      frozenAt: null,
      productName: 'Monthly',
    },
    ...overrides,
  };
}

describe('gym overview rules', () => {
  it('counts active, inactive, new, and expiring members without amounts', () => {
    const summary = memberOverview(
      [
        member(),
        member({
          id: 'member-2',
          fullName: 'Expired',
          membership: {
            status: 'active',
            currentPeriodStart: new Date('2026-10-01T00:00:00.000Z'),
            currentPeriodEnd: new Date('2026-10-20T00:00:00.000Z'),
            frozenAt: null,
            productName: 'Monthly',
          },
        }),
        member({ id: 'member-3', fullName: 'Left', leftAt: now, membership: null }),
      ],
      now,
    );
    expect(summary.activeMembers).toBe(1);
    expect(summary.inactiveMembers).toBe(1);
    expect(summary.leftMembers).toBe(1);
    expect(summary.newRegistrations.count).toBe(2);
    expect(summary.expiringMemberships).toHaveLength(1);
    expect(summary.membershipDistribution).toEqual([
      { productName: 'Monthly', count: 2 },
    ]);
    expect(JSON.stringify(summary)).not.toContain('Paise');
  });

  it('counts renewals in the current month and the last 30 days', () => {
    expect(
      renewalCounts(
        [
          { action: 'renew', paidOn: new Date('2026-11-02T00:00:00.000Z') },
          { action: 'assign', paidOn: new Date('2026-11-02T00:00:00.000Z') },
          { action: 'renew', paidOn: new Date('2026-10-01T00:00:00.000Z') },
        ],
        now,
      ),
    ).toEqual({ thisMonth: 1, last30Days: 1 });
  });
});
