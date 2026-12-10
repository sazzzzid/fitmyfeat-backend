import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { isInEffect } from '../memberships/membership-state.js';
import { StaffService } from '../staff/staff.service.js';
import {
  ACCOUNT_INACTIVE,
  ACCOUNT_SUSPENDED,
  ATTENDANCE_DUPLICATE,
  MEMBERSHIP_REQUIRED,
  NOT_CHECKED_IN,
  VISIT_NOT_FOUND,
  dayRange,
  monthRange,
  parseCorrection,
  parseDay,
  parseMonth,
  utcDay,
} from './attendance-rules.js';

const GYM_NOT_ACTIVE = 'Member management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const CODE = /^ffq_[0-9a-f]{32}$/;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async code(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    if (member.attendanceCode) {
      return { memberId: member.id, code: member.attendanceCode };
    }
    const code = `ffq_${randomBytes(16).toString('hex')}`;
    await this.prisma.member.update({ where: { id: member.id }, data: { attendanceCode: code } });
    return { memberId: member.id, code };
  }

  async checkIn(callerId: string, memberId: string) {
    return this.enter(callerId, memberId, 'manual');
  }

  async checkInQr(callerId: string, body: object) {
    const code = (body as { code?: unknown }).code;
    if (typeof code !== 'string' || !CODE.test(code)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const gymId = await this.activeGym(callerId);
    const member = await this.prisma.member.findFirst({ where: { attendanceCode: code, gymId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    return this.enter(callerId, member.id, 'qr');
  }

  async checkOut(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    await this.requireMember(gymId, memberId);
    const visit = await this.prisma.attendanceVisit.findFirst({
      where: { gymId, memberId, checkedOutAt: null },
      orderBy: { checkedInAt: 'desc' },
    });
    if (!visit) {
      throw new ConflictException(NOT_CHECKED_IN);
    }
    const updated = await this.prisma.attendanceVisit.update({
      where: { id: visit.id },
      data: { checkedOutAt: new Date() },
      include: { member: { select: { fullName: true } } },
    });
    return presentVisit(updated);
  }

  async correct(callerId: string, visitId: string, body: object) {
    const values = parseCorrection(body);
    const gymId = await this.activeGym(callerId);
    if (!isUUID(visitId)) {
      throw new NotFoundException(VISIT_NOT_FOUND);
    }
    const visit = await this.prisma.attendanceVisit.findFirst({ where: { id: visitId, gymId } });
    if (!visit) {
      throw new NotFoundException(VISIT_NOT_FOUND);
    }
    const checkedInAt = values.checkedInAt ?? visit.checkedInAt;
    const checkedOutAt = values.checkedOutAt === undefined ? visit.checkedOutAt : values.checkedOutAt;
    if (checkedOutAt && checkedOutAt.getTime() < checkedInAt.getTime()) {
      throw new BadRequestException('Attendance values are not valid');
    }
    try {
      const updated = await this.prisma.attendanceVisit.update({
        where: { id: visit.id },
        data: { ...values, correctedAt: new Date() },
        include: { member: { select: { fullName: true } } },
      });
      return presentVisit(updated);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ATTENDANCE_DUPLICATE);
      }
      throw error;
    }
  }

  async history(callerId: string, memberId?: string, day?: string) {
    const gymId = await this.activeGym(callerId);
    const range = day === undefined ? undefined : dayRange(parseDay(day));
    if (memberId !== undefined && !isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const visits = await this.prisma.attendanceVisit.findMany({
      where: {
        gymId,
        ...(memberId ? { memberId } : {}),
        ...(range ? { checkedInAt: { gte: range.start, lt: range.end } } : {}),
      },
      include: { member: { select: { fullName: true } } },
      orderBy: { checkedInAt: 'desc' },
      take: 50,
    });
    return { visits: visits.map(presentVisit) };
  }

  async daily(callerId: string, day: unknown) {
    const gymId = await this.activeGym(callerId);
    const parsed = parseDay(day);
    const range = dayRange(parsed);
    const visits = await this.prisma.attendanceVisit.findMany({
      where: { gymId, checkedInAt: { gte: range.start, lt: range.end } },
      include: { member: { select: { fullName: true } } },
      orderBy: { checkedInAt: 'asc' },
    });
    return {
      day: parsed,
      present: new Set(visits.map((visit) => visit.memberId)).size,
      stillIn: visits.filter((visit) => visit.checkedOutAt === null).length,
      visits: visits.map(presentVisit),
    };
  }

  async monthly(callerId: string, month: unknown) {
    const gymId = await this.activeGym(callerId);
    const parsed = parseMonth(month);
    const range = monthRange(parsed);
    const visits = await this.prisma.attendanceVisit.findMany({
      where: { gymId, checkedInAt: { gte: range.start, lt: range.end } },
      select: { memberId: true, checkedInAt: true },
    });
    const byDay = new Map<string, Set<string>>();
    for (const visit of visits) {
      const day = utcDay(visit.checkedInAt);
      const members = byDay.get(day) ?? new Set<string>();
      members.add(visit.memberId);
      byDay.set(day, members);
    }
    return {
      month: parsed,
      visitCount: visits.length,
      presentMembers: new Set(visits.map((visit) => visit.memberId)).size,
      days: [...byDay.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([day, members]) => ({ day, present: members.size })),
    };
  }

  async alerts(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const todayStart = new Date(`${utcDay(now)}T00:00:00.000Z`);
    const members = await this.prisma.member.findMany({
      where: { gymId, leftAt: null },
      include: {
        membership: true,
        visits: { orderBy: { checkedInAt: 'desc' }, take: 1 },
      },
      take: 200,
    });
    const absent = members
      .filter((member) => member.membership && isInEffect(member.membership, now))
      .filter((member) => {
        const last = member.visits[0]?.checkedInAt;
        return !last || last.getTime() < weekAgo.getTime();
      })
      .slice(0, 50)
      .map((member) => ({
        memberId: member.id,
        fullName: member.fullName,
        lastVisitAt: member.visits[0]?.checkedInAt.toISOString() ?? null,
      }));
    const open = await this.prisma.attendanceVisit.findMany({
      where: { gymId, checkedOutAt: null, checkedInAt: { lt: todayStart } },
      include: { member: { select: { fullName: true } } },
      orderBy: { checkedInAt: 'asc' },
      take: 50,
    });
    return {
      absent,
      openOvernight: open.map((visit) => ({
        visitId: visit.id,
        memberId: visit.memberId,
        fullName: visit.member.fullName,
        checkedInAt: visit.checkedInAt.toISOString(),
      })),
    };
  }

  private async enter(callerId: string, memberId: string, source: 'manual' | 'qr') {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const now = new Date();
    this.validateEntry(member, now);
    const last = await this.prisma.attendanceVisit.findFirst({
      where: { memberId: member.id },
      orderBy: { checkedInAt: 'desc' },
    });
    if (last?.checkedOutAt === null) {
      throw new ConflictException(ATTENDANCE_DUPLICATE);
    }
    try {
      const visit = await this.prisma.attendanceVisit.create({
        data: { gymId, memberId: member.id, source, checkedInAt: now },
        include: { member: { select: { fullName: true } } },
      });
      return presentVisit(visit);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ATTENDANCE_DUPLICATE);
      }
      throw error;
    }
  }

  private validateEntry(member: {
    leftAt: Date | null;
    accountStatus: 'active' | 'inactive' | 'suspended';
    membership: { status: 'active' | 'frozen'; currentPeriodStart: Date; currentPeriodEnd: Date; frozenAt: Date | null } | null;
  }, now: Date) {
    if (member.leftAt) {
      throw new ConflictException(MEMBER_LEFT);
    }
    if (member.accountStatus === 'inactive') {
      throw new ConflictException(ACCOUNT_INACTIVE);
    }
    if (member.accountStatus === 'suspended') {
      throw new ConflictException(ACCOUNT_SUSPENDED);
    }
    if (!member.membership || !isInEffect(member.membership, now)) {
      throw new ConflictException(MEMBERSHIP_REQUIRED);
    }
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, gymId },
      include: { membership: true },
    });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    return member;
  }

  private async activeGym(callerId: string): Promise<string> {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }
}

function presentVisit(visit: {
  id: string;
  memberId: string;
  source: string;
  checkedInAt: Date;
  checkedOutAt: Date | null;
  note: string | null;
  correctedAt: Date | null;
  member: { fullName: string };
}) {
  return {
    id: visit.id,
    memberId: visit.memberId,
    fullName: visit.member.fullName,
    source: visit.source,
    checkedInAt: visit.checkedInAt.toISOString(),
    checkedOutAt: visit.checkedOutAt?.toISOString() ?? null,
    note: visit.note,
    correctedAt: visit.correctedAt?.toISOString() ?? null,
  };
}
