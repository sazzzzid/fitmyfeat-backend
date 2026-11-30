import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import { attendanceSummary, monthRange, utcDay } from '../attendance/attendance-rules.js';
import { leadOverview } from '../leads/lead-rules.js';
import { upcomingClasses } from '../classes/class-rules.js';
import { ACTIVITY_LIMIT, memberOverview, renewalCounts } from './gym-overview-rules.js';

const GYM_NOT_ACTIVE = 'Gym overview requires an active gym';

@Injectable()
export class GymOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async overview(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    const now = new Date();
    const month = monthRange(utcDay(now).slice(0, 7));
    const [members, payments, staff, audits, visits, leads, slots] = await Promise.all([
      this.prisma.member.findMany({
        where: { gymId: gym.id },
        include: { membership: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.membershipPayment.findMany({
        where: { gymId: gym.id },
        select: { action: true, paidOn: true, createdAt: true, memberId: true },
      }),
      this.prisma.staffMember.findMany({
        where: { gymId: gym.id },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.auditLog.findMany({
        where: { gymId: gym.id },
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: ACTIVITY_LIMIT,
      }),
      this.prisma.attendanceVisit.findMany({
        where: { gymId: gym.id, checkedInAt: { gte: month.start, lt: month.end } },
        select: { memberId: true, checkedInAt: true },
      }),
      this.prisma.lead.findMany({ where: { gymId: gym.id }, select: { stage: true } }),
      this.prisma.classSlot.findMany({
        where: { gymId: gym.id, fitnessClass: { active: true } },
        select: { weekday: true, starts: true, fitnessClass: { select: { name: true } } },
      }),
    ]);
    const summary = memberOverview(
      members.map((member) => ({
        id: member.id,
        fullName: member.fullName,
        leftAt: member.leftAt,
        createdAt: member.createdAt,
        membership: member.membership
          ? {
              status: member.membership.status,
              currentPeriodStart: member.membership.currentPeriodStart,
              currentPeriodEnd: member.membership.currentPeriodEnd,
              frozenAt: member.membership.frozenAt,
              productName: member.membership.productName,
            }
          : null,
      })),
      now,
    );
    const trainers = staff.filter((person) => person.title === 'trainer');
    return {
      gymId: gym.id,
      gymName: gym.gymName,
      generatedAt: now.toISOString(),
      ...summary,
      attendance: attendanceSummary(visits, now),
      leads: leadOverview(leads.map((lead) => lead.stage)),
      renewals: renewalCounts(payments, now),
      classes: upcomingClasses(slots.map((slot) => ({ name: slot.fitnessClass.name, weekday: slot.weekday, starts: slot.starts })), now),
      trainers: {
        trainerCount: trainers.length,
        activeTrainerCount: trainers.filter((person) => person.disabledAt === null).length,
        staffCount: staff.length,
        disabledStaffCount: staff.filter((person) => person.disabledAt !== null).length,
        trainers: trainers.map((person) => ({
          id: person.id,
          fullName: person.fullName,
          disabled: person.disabledAt !== null,
        })),
      },
      notifications: notifications(summary),
      recentActivities: activities(audits, members, payments),
    };
  }
}

function notifications(summary: {
  newRegistrations: { count: number };
  expiringMemberships: unknown[];
}) {
  return [
    { kind: 'new_registrations' as const, count: summary.newRegistrations.count },
    { kind: 'expiring_memberships' as const, count: summary.expiringMemberships.length },
  ];
}

function activities(
  audits: Array<{ id: string; action: string; createdAt: Date; actor: { email: string } }>,
  members: Array<{ id: string; fullName: string; createdAt: Date }>,
  payments: Array<{ action: string; createdAt: Date; memberId: string }>,
) {
  const rows = [
    ...audits.map((row) => ({
      id: row.id,
      kind: 'audit' as const,
      action: row.action,
      actorEmail: row.actor.email,
      createdAt: row.createdAt.toISOString(),
    })),
    ...members.slice(0, ACTIVITY_LIMIT).map((member) => ({
      id: member.id,
      kind: 'member_registered' as const,
      action: 'member_registered',
      label: member.fullName,
      createdAt: member.createdAt.toISOString(),
    })),
    ...payments.slice(0, ACTIVITY_LIMIT).map((payment) => ({
      id: `${payment.memberId}:${payment.createdAt.toISOString()}`,
      kind: 'membership_payment' as const,
      action: payment.action,
      createdAt: payment.createdAt.toISOString(),
    })),
  ];
  return rows
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, ACTIVITY_LIMIT);
}
