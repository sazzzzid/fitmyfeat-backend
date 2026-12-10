import { isInEffect, matchesMemberFilter, type MembershipClock } from '../../memberships/membership-state.js';

export const NEW_MEMBER_DAYS = 30;
export const ACTIVITY_LIMIT = 20;

export interface OverviewMembership extends MembershipClock {
  productName: string;
}

export interface OverviewMember {
  id: string;
  fullName: string;
  leftAt: Date | null;
  createdAt: Date;
  membership: OverviewMembership | null;
}

export function memberOverview(members: OverviewMember[], now: Date) {
  const staying = members.filter((member) => member.leftAt === null);
  const active = staying.filter((member) => member.membership !== null && isInEffect(member.membership, now));
  const expiring = staying.filter((member) =>
    matchesMemberFilter(member.leftAt, member.membership, 'expiring', now),
  );
  const since = now.getTime() - NEW_MEMBER_DAYS * 86_400_000;
  const registrations = staying
    .filter((member) => member.createdAt.getTime() >= since)
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  const distribution = new Map<string | null, number>();
  for (const member of staying) {
    const key = member.membership?.productName ?? null;
    distribution.set(key, (distribution.get(key) ?? 0) + 1);
  }
  return {
    activeMembers: active.length,
    inactiveMembers: staying.length - active.length,
    leftMembers: members.length - staying.length,
    newRegistrations: {
      days: NEW_MEMBER_DAYS,
      count: registrations.length,
      members: registrations.slice(0, 10).map((member) => ({
        id: member.id,
        fullName: member.fullName,
        createdAt: member.createdAt.toISOString(),
      })),
    },
    expiringMemberships: expiring.slice(0, 20).map((member) => ({
      memberId: member.id,
      fullName: member.fullName,
      productName: member.membership?.productName ?? null,
      currentPeriodEnd: member.membership?.currentPeriodEnd.toISOString() ?? null,
    })),
    membershipDistribution: [...distribution.entries()].map(([productName, count]) => ({
      productName,
      count,
    })),
  };
}

export function renewalCounts(
  payments: Array<{ action: string; paidOn: Date }>,
  now: Date,
) {
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear();
  const since = now.getTime() - NEW_MEMBER_DAYS * 86_400_000;
  const renewals = payments.filter((payment) => payment.action === 'renew');
  return {
    thisMonth: renewals.filter(
      (payment) => payment.paidOn.getUTCFullYear() === year && payment.paidOn.getUTCMonth() === month,
    ).length,
    last30Days: renewals.filter((payment) => payment.paidOn.getTime() >= since).length,
  };
}
