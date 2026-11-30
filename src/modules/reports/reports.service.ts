import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { attendanceSummary, monthRange, utcDay } from '../attendance/attendance-rules.js';
import { memberOverview, renewalCounts } from '../gym-overview/gym-overview-rules.js';
import { conversionReport, leadOverview } from '../leads/lead-rules.js';
import { isInEffect } from '../members/membership-state.js';
import { StaffService } from '../staff/staff.service.js';
import { retention } from './reports-rules.js';

const GYM_NOT_ACTIVE = 'Reports require an active gym';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async report(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    const now = new Date();
    const month = monthRange(utcDay(now).slice(0, 7));
    const [members, payments, visits, leads, trainers, sessions, branches, audits] = await Promise.all([
      this.prisma.member.findMany({ where: { gymId: gym.id }, include: { membership: true } }),
      this.prisma.membershipPayment.findMany({ where: { gymId: gym.id }, select: { action: true, paidOn: true } }),
      this.prisma.attendanceVisit.findMany({
        where: { gymId: gym.id, checkedInAt: { gte: month.start, lt: month.end } },
        select: { memberId: true, checkedInAt: true },
      }),
      this.prisma.lead.findMany({ where: { gymId: gym.id }, select: { stage: true, source: true } }),
      this.prisma.staffMember.findMany({
        where: { gymId: gym.id, title: 'trainer' },
        include: {
          trainees: { select: { id: true } },
          attendance: { where: { workDay: { gte: month.start, lt: month.end }, status: 'present' }, select: { id: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.classSession.findMany({
        where: { gymId: gym.id, sessionOn: { gte: month.start, lt: month.end } },
        include: { bookings: { select: { status: true } } },
      }),
      this.prisma.gymBranch.findMany({ where: { gymId: gym.id }, orderBy: { name: 'asc' } }),
      this.prisma.auditLog.findMany({
        where: { gymId: gym.id },
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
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
    const openBookings = sessions.flatMap((session) => session.bookings).filter((booking) => booking.status !== 'cancelled');
    return {
      generatedAt: now.toISOString(),
      members: {
        total: members.length,
        active: summary.activeMembers,
        inactive: summary.inactiveMembers,
        left: summary.leftMembers,
      },
      membership: { plans: summary.membershipDistribution },
      attendance: attendanceSummary(visits, now),
      renewals: renewalCounts(payments, now),
      leads: { ...leadOverview(leads.map((lead) => lead.stage)), conversionPercent: conversionReport(leads).conversionPercent },
      trainers: {
        trainers: trainers.map((trainer) => ({
          id: trainer.id,
          fullName: trainer.fullName,
          disabled: trainer.disabledAt !== null,
          assignedMembers: trainer.trainees.length,
          presentDays: trainer.attendance.length,
        })),
      },
      classes: {
        recorded: true,
        sessionCount: sessions.length,
        bookingCount: openBookings.length,
        attendedCount: openBookings.filter((booking) => booking.status === 'attended').length,
      },
      retention: retention(members.length, summary.leftMembers),
      branches: branchReport(branches, members, now),
      activity: {
        events: audits.map((row) => ({
          id: row.id,
          action: row.action,
          actorEmail: row.actor.email,
          createdAt: row.createdAt.toISOString(),
        })),
      },
    };
  }
}

function branchReport(
  branches: Array<{ id: string; name: string }>,
  members: Array<{ branchId: string | null; leftAt: Date | null; membership: { status: 'active' | 'frozen'; currentPeriodStart: Date; currentPeriodEnd: Date; frozenAt: Date | null } | null }>,
  now: Date,
) {
  const staying = members.filter((member) => member.leftAt === null);
  const count = (branchId: string | null) => {
    const rows = staying.filter((member) => member.branchId === branchId);
    return {
      members: rows.length,
      activeMembers: rows.filter((member) => member.membership !== null && isInEffect(member.membership, now)).length,
    };
  };
  return {
    branches: branches.map((branch) => ({ id: branch.id, name: branch.name, ...count(branch.id) })),
    unassigned: count(null),
  };
}
