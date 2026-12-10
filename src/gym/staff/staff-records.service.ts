import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from './staff.service.js';
import {
  LEAVE_CLOSED,
  LEAVE_NOT_FOUND,
  LEAVE_OVERLAP,
  NOT_TRAINER,
  TRAINER_NOT_FOUND,
  overlaps,
  parseLeave,
  parseProfile,
  parseShifts,
  parseStaffAttendance,
} from './staff-record-rules.js';

const GYM_NOT_ACTIVE = 'Staff management requires an active gym';
const STAFF_NOT_FOUND = 'Staff member was not found';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const STAFF_DISABLED = 'Staff account is disabled';

const staffInclude = { user: { select: { email: true } }, template: { select: { name: true } } } as const;

@Injectable()
export class StaffRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async roster(callerId: string, kind: 'trainer' | 'reception' | 'manager') {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.staffMember.findMany({
      where: {
        gymId,
        ...(kind === 'manager' ? { template: { name: 'Manager' } } : { title: kind }),
      },
      include: staffInclude,
      orderBy: { fullName: 'asc' },
    });
    return { staff: rows.map(presentStaff) };
  }

  async profile(callerId: string, staffId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    const [shifts, attendance, leave, trainees] = await Promise.all([
      this.prisma.staffShift.findMany({ where: { staffId: row.id }, orderBy: { weekday: 'asc' } }),
      this.prisma.staffAttendance.findMany({ where: { staffId: row.id }, orderBy: { workDay: 'desc' }, take: 14 }),
      this.prisma.staffLeave.findMany({ where: { staffId: row.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.memberTrainer.findMany({
        where: { staffId: row.id },
        include: { member: { select: { id: true, fullName: true } } },
      }),
    ]);
    return {
      ...presentStaff(row),
      shifts: shifts.map((shift) => ({ weekday: shift.weekday, starts: shift.starts, ends: shift.ends })),
      attendance: attendance.map((row) => ({ day: row.workDay.toISOString().slice(0, 10), status: row.status })),
      leave: leave.map(presentLeave),
      members: trainees.map((row) => ({ id: row.member.id, fullName: row.member.fullName })),
    };
  }

  async updateProfile(callerId: string, staffId: string, body: object) {
    const values = parseProfile(body);
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    await this.prisma.staffMember.update({ where: { id: row.id }, data: values });
    return this.profile(callerId, row.id);
  }

  async replaceShifts(callerId: string, staffId: string, body: object) {
    const shifts = parseShifts(body);
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    await this.prisma.$transaction([
      this.prisma.staffShift.deleteMany({ where: { staffId: row.id } }),
      this.prisma.staffShift.createMany({
        data: shifts.map((shift) => ({ gymId, staffId: row.id, ...shift })),
      }),
    ]);
    return this.profile(callerId, row.id);
  }

  async markAttendance(callerId: string, staffId: string, body: object) {
    const values = parseStaffAttendance(body);
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    const workDay = new Date(`${values.day}T00:00:00.000Z`);
    const saved = await this.prisma.staffAttendance.upsert({
      where: { staffId_workDay: { staffId: row.id, workDay } },
      create: { gymId, staffId: row.id, workDay, status: values.status },
      update: { status: values.status },
    });
    return { staffId: row.id, day: saved.workDay.toISOString().slice(0, 10), status: saved.status };
  }

  async attendance(callerId: string, day: unknown) {
    const parsed = parseStaffAttendance({ day, status: 'present' }).day;
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.staffAttendance.findMany({
      where: { gymId, workDay: new Date(`${parsed}T00:00:00.000Z`) },
      include: { staff: { select: { fullName: true } } },
      orderBy: { staff: { fullName: 'asc' } },
    });
    return {
      day: parsed,
      attendance: rows.map((row) => ({ staffId: row.staffId, fullName: row.staff.fullName, status: row.status })),
    };
  }

  async requestLeave(callerId: string, staffId: string, body: object) {
    const values = parseLeave(body);
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    const existing = await this.prisma.staffLeave.findMany({
      where: { staffId: row.id, status: { in: ['requested', 'approved'] } },
    });
    if (existing.some((leave) => overlaps(values.startsOn, values.endsOn, leave.startsOn.toISOString().slice(0, 10), leave.endsOn.toISOString().slice(0, 10)))) {
      throw new ConflictException(LEAVE_OVERLAP);
    }
    const leave = await this.prisma.staffLeave.create({
      data: {
        gymId,
        staffId: row.id,
        startsOn: new Date(`${values.startsOn}T00:00:00.000Z`),
        endsOn: new Date(`${values.endsOn}T00:00:00.000Z`),
        reason: values.reason,
      },
    });
    return presentLeave(leave);
  }

  async decideLeave(callerId: string, leaveId: string, approved: boolean) {
    const gymId = await this.activeGym(callerId);
    if (!isUUID(leaveId)) {
      throw new NotFoundException(LEAVE_NOT_FOUND);
    }
    const leave = await this.prisma.staffLeave.findFirst({ where: { id: leaveId, gymId } });
    if (!leave) {
      throw new NotFoundException(LEAVE_NOT_FOUND);
    }
    if (leave.status !== 'requested') {
      throw new ConflictException(LEAVE_CLOSED);
    }
    const decided = await this.prisma.staffLeave.update({
      where: { id: leave.id },
      data: { status: approved ? 'approved' : 'rejected', decidedAt: new Date() },
    });
    return presentLeave(decided);
  }

  async assignTrainer(callerId: string, memberId: string, body: object) {
    const staffId = (body as { staffId?: unknown }).staffId;
    if (typeof staffId !== 'string' || !isUUID(staffId)) {
      throw new NotFoundException(STAFF_NOT_FOUND);
    }
    const gymId = await this.activeGym(callerId);
    const trainer = await this.load(gymId, staffId);
    if (trainer.title !== 'trainer') {
      throw new ConflictException(NOT_TRAINER);
    }
    if (trainer.disabledAt) {
      throw new ConflictException(STAFF_DISABLED);
    }
    if (!isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    if (member.leftAt) {
      throw new ConflictException(MEMBER_LEFT);
    }
    await this.prisma.memberTrainer.upsert({
      where: { memberId: member.id },
      create: { gymId, memberId: member.id, staffId: trainer.id },
      update: { staffId: trainer.id },
    });
    return { memberId: member.id, staffId: trainer.id, fullName: trainer.fullName };
  }

  async clearTrainer(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    if (!isUUID(memberId)) {
      throw new NotFoundException(TRAINER_NOT_FOUND);
    }
    const removed = await this.prisma.memberTrainer.deleteMany({ where: { memberId, gymId } });
    if (removed.count !== 1) {
      throw new NotFoundException(TRAINER_NOT_FOUND);
    }
    return { deleted: true };
  }

  private async load(gymId: string, staffId: string) {
    if (!isUUID(staffId)) {
      throw new NotFoundException(STAFF_NOT_FOUND);
    }
    const row = await this.prisma.staffMember.findFirst({ where: { id: staffId, gymId }, include: staffInclude });
    if (!row) {
      throw new NotFoundException(STAFF_NOT_FOUND);
    }
    return row;
  }

  private async activeGym(callerId: string): Promise<string> {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }
}

function presentStaff(staff: {
  id: string;
  fullName: string;
  title: string;
  canView: boolean;
  canCreate: boolean;
  canManage: boolean;
  disabledAt: Date | null;
  phone: string | null;
  bio: string | null;
  createdAt: Date;
  user: { email: string };
  template: { name: string };
}) {
  return {
    id: staff.id,
    email: staff.user.email,
    fullName: staff.fullName,
    title: staff.title,
    template: staff.template.name,
    view: staff.canView,
    create: staff.canCreate,
    manage: staff.canManage,
    disabled: staff.disabledAt !== null,
    phone: staff.phone,
    bio: staff.bio,
    createdAt: staff.createdAt.toISOString(),
  };
}

function presentLeave(leave: {
  id: string;
  startsOn: Date;
  endsOn: Date;
  reason: string;
  status: string;
  decidedAt: Date | null;
}) {
  return {
    id: leave.id,
    startsOn: leave.startsOn.toISOString().slice(0, 10),
    endsOn: leave.endsOn.toISOString().slice(0, 10),
    reason: leave.reason,
    status: leave.status,
    decidedAt: leave.decidedAt?.toISOString() ?? null,
  };
}
