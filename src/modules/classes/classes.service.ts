import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  BOOKING_APPROVED,
  BOOKING_CANCELLED,
  BOOKING_CLOSED,
  BOOKING_EXISTS,
  BOOKING_NOT_APPROVED,
  BOOKING_NOT_FOUND,
  CLASS_FULL,
  CLASS_INACTIVE,
  CLASS_NOT_FOUND,
  SESSION_NOT_FOUND,
  parseClass,
  parseDay,
  parseParticipation,
  parseRange,
  parseSlots,
} from './class-rules.js';

const GYM_NOT_ACTIVE = 'Class management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const ACCOUNT_INACTIVE = 'Member account is inactive';
const ACCOUNT_SUSPENDED = 'Member account is suspended';
const STAFF_NOT_FOUND = 'Staff member was not found';
const STAFF_DISABLED = 'Staff account is disabled';
const NOT_TRAINER = 'Staff is not a trainer';
const SEATED = ['approved', 'attended', 'missed'];

@Injectable()
export class ClassesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async list(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const classes = await this.prisma.fitnessClass.findMany({
      where: { gymId },
      include: { trainer: { select: { id: true, fullName: true } }, slots: { orderBy: [{ weekday: 'asc' }, { starts: 'asc' }] } },
      orderBy: { name: 'asc' },
    });
    return { classes: classes.map(presentClass) };
  }

  async create(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseClass(body, false);
    if (values.trainerId) await this.requireTrainer(gymId, values.trainerId);
    const created = await this.prisma.fitnessClass.create({
      data: { gymId, name: values.name!, description: values.description ?? null, capacity: values.capacity!, trainerId: values.trainerId ?? null },
      include: { trainer: { select: { id: true, fullName: true } }, slots: true },
    });
    return presentClass(created);
  }

  async update(callerId: string, classId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.requireClass(gymId, classId);
    const values = parseClass(body, true);
    if (values.trainerId) await this.requireTrainer(gymId, values.trainerId);
    const saved = await this.prisma.fitnessClass.update({
      where: { id: classId },
      data: values,
      include: { trainer: { select: { id: true, fullName: true } }, slots: { orderBy: [{ weekday: 'asc' }, { starts: 'asc' }] } },
    });
    return presentClass(saved);
  }

  async schedule(callerId: string, classId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.requireClass(gymId, classId);
    const slots = parseSlots(body);
    await this.prisma.$transaction(async (tx) => {
      await tx.classSlot.deleteMany({ where: { classId } });
      if (slots.length > 0) {
        await tx.classSlot.createMany({ data: slots.map((slot) => ({ gymId, classId, ...slot })) });
      }
    });
    return this.one(gymId, classId);
  }

  async sessions(callerId: string, day: unknown) {
    const gymId = await this.activeGym(callerId);
    const sessionOn = parseDay(day);
    const weekday = new Date(`${sessionOn}T00:00:00.000Z`).getUTCDay();
    const slots = await this.prisma.classSlot.findMany({
      where: { gymId, weekday, fitnessClass: { active: true } },
    });
    if (slots.length > 0) {
      await this.prisma.classSession.createMany({
        data: slots.map((slot) => ({ gymId, classId: slot.classId, sessionOn: utcDate(sessionOn), starts: slot.starts, ends: slot.ends })),
        skipDuplicates: true,
      });
    }
    const rows = await this.prisma.classSession.findMany({
      where: { gymId, sessionOn: utcDate(sessionOn) },
      include: sessionInclude,
      orderBy: [{ starts: 'asc' }, { fitnessClass: { name: 'asc' } }],
    });
    return { day: sessionOn, sessions: rows.map(presentSession) };
  }

  async bookings(callerId: string, sessionId: string) {
    const gymId = await this.activeGym(callerId);
    await this.requireSession(gymId, sessionId);
    const rows = await this.prisma.classBooking.findMany({
      where: { sessionId },
      include: { member: { select: { fullName: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return { bookings: rows.map(presentBooking) };
  }

  async book(callerId: string, sessionId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const session = await this.requireSession(gymId, sessionId);
    if (!session.fitnessClass.active) throw new ConflictException(CLASS_INACTIVE);
    const memberId = memberFrom(body);
    await this.requireMember(gymId, memberId);
    const seated = session.bookings.filter((booking) => SEATED.includes(booking.status)).length;
    try {
      const booking = await this.prisma.classBooking.create({
        data: { gymId, sessionId, memberId, status: seated >= session.fitnessClass.capacity ? 'waiting' : 'requested' },
        include: { member: { select: { fullName: true } } },
      });
      return presentBooking(booking);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(BOOKING_EXISTS);
      throw error;
    }
  }

  async approve(callerId: string, bookingId: string) {
    const gymId = await this.activeGym(callerId);
    const booking = await this.requireBooking(gymId, bookingId);
    if (booking.status === 'cancelled') throw new ConflictException(BOOKING_CANCELLED);
    if (!['requested', 'waiting'].includes(booking.status)) throw new ConflictException(BOOKING_APPROVED);
    const seated = await this.prisma.classBooking.count({ where: { sessionId: booking.sessionId, status: { in: SEATED } } });
    if (seated >= booking.session.fitnessClass.capacity) throw new ConflictException(CLASS_FULL);
    const saved = await this.prisma.classBooking.update({
      where: { id: booking.id },
      data: { status: 'approved' },
      include: { member: { select: { fullName: true } } },
    });
    return presentBooking(saved);
  }

  async cancel(callerId: string, bookingId: string) {
    const gymId = await this.activeGym(callerId);
    const booking = await this.requireBooking(gymId, bookingId);
    if (booking.status === 'cancelled') throw new ConflictException(BOOKING_CANCELLED);
    if (booking.status === 'attended' || booking.status === 'missed') throw new ConflictException(BOOKING_CLOSED);
    const saved = await this.prisma.classBooking.update({
      where: { id: booking.id },
      data: { status: 'cancelled' },
      include: { member: { select: { fullName: true } } },
    });
    return presentBooking(saved);
  }

  async participate(callerId: string, bookingId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const booking = await this.requireBooking(gymId, bookingId);
    if (!SEATED.includes(booking.status)) throw new ConflictException(BOOKING_NOT_APPROVED);
    const saved = await this.prisma.classBooking.update({
      where: { id: booking.id },
      data: { status: parseParticipation(body) },
      include: { member: { select: { fullName: true } } },
    });
    return presentBooking(saved);
  }

  async report(callerId: string, from: unknown, to: unknown) {
    const gymId = await this.activeGym(callerId);
    const range = parseRange(from, to);
    const sessions = await this.prisma.classSession.findMany({
      where: { gymId, sessionOn: { gte: utcDate(range.from), lte: utcDate(range.to) } },
      include: { fitnessClass: { select: { id: true, name: true } }, bookings: { select: { status: true } } },
    });
    const byClass = new Map<string, { classId: string; name: string; sessions: number; bookings: number; attended: number }>();
    let bookingCount = 0;
    let attendedCount = 0;
    for (const session of sessions) {
      const row = byClass.get(session.classId) ?? { classId: session.classId, name: session.fitnessClass.name, sessions: 0, bookings: 0, attended: 0 };
      row.sessions += 1;
      for (const booking of session.bookings) {
        if (booking.status === 'cancelled') continue;
        row.bookings += 1;
        bookingCount += 1;
        if (booking.status === 'attended') {
          row.attended += 1;
          attendedCount += 1;
        }
      }
      byClass.set(session.classId, row);
    }
    return { from: range.from, to: range.to, sessionCount: sessions.length, bookingCount, attendedCount, classes: [...byClass.values()] };
  }

  private async one(gymId: string, classId: string) {
    return presentClass(await this.requireClass(gymId, classId));
  }

  private async requireClass(gymId: string, classId: string) {
    if (!isUUID(classId)) throw new NotFoundException(CLASS_NOT_FOUND);
    const row = await this.prisma.fitnessClass.findFirst({
      where: { id: classId, gymId },
      include: { trainer: { select: { id: true, fullName: true } }, slots: { orderBy: [{ weekday: 'asc' }, { starts: 'asc' }] } },
    });
    if (!row) throw new NotFoundException(CLASS_NOT_FOUND);
    return row;
  }

  private async requireSession(gymId: string, sessionId: string) {
    if (!isUUID(sessionId)) throw new NotFoundException(SESSION_NOT_FOUND);
    const row = await this.prisma.classSession.findFirst({ where: { id: sessionId, gymId }, include: sessionInclude });
    if (!row) throw new NotFoundException(SESSION_NOT_FOUND);
    return row;
  }

  private async requireBooking(gymId: string, bookingId: string) {
    if (!isUUID(bookingId)) throw new NotFoundException(BOOKING_NOT_FOUND);
    const row = await this.prisma.classBooking.findFirst({
      where: { id: bookingId, gymId },
      include: { member: { select: { fullName: true } }, session: { include: { fitnessClass: { select: { capacity: true } } } } },
    });
    if (!row) throw new NotFoundException(BOOKING_NOT_FOUND);
    return row;
  }

  private async requireTrainer(gymId: string, staffId: string) {
    const staff = await this.prisma.staffMember.findFirst({ where: { id: staffId, gymId } });
    if (!staff) throw new NotFoundException(STAFF_NOT_FOUND);
    if (staff.disabledAt) throw new ConflictException(STAFF_DISABLED);
    if (staff.title !== 'trainer') throw new ConflictException(NOT_TRAINER);
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) throw new NotFoundException(MEMBER_NOT_FOUND);
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) throw new NotFoundException(MEMBER_NOT_FOUND);
    if (member.leftAt) throw new ConflictException(MEMBER_LEFT);
    if (member.accountStatus === 'inactive') throw new ConflictException(ACCOUNT_INACTIVE);
    if (member.accountStatus === 'suspended') throw new ConflictException(ACCOUNT_SUSPENDED);
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

const sessionInclude = {
  fitnessClass: { select: { name: true, capacity: true, active: true, trainer: { select: { id: true, fullName: true } } } },
  bookings: { select: { status: true } },
} as const;

function presentClass(row: {
  id: string;
  name: string;
  description: string | null;
  capacity: number;
  active: boolean;
  trainer: { id: string; fullName: string } | null;
  slots: Array<{ weekday: number; starts: string; ends: string }>;
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    capacity: row.capacity,
    active: row.active,
    trainer: row.trainer,
    slots: row.slots.map((slot) => ({ weekday: slot.weekday, starts: slot.starts, ends: slot.ends })),
  };
}

function presentSession(row: {
  id: string;
  sessionOn: Date;
  starts: string;
  ends: string;
  fitnessClass: { name: string; capacity: number; trainer: { id: string; fullName: string } | null };
  bookings: Array<{ status: string }>;
}) {
  return {
    id: row.id,
    className: row.fitnessClass.name,
    sessionOn: row.sessionOn.toISOString().slice(0, 10),
    starts: row.starts,
    ends: row.ends,
    capacity: row.fitnessClass.capacity,
    trainer: row.fitnessClass.trainer,
    approved: row.bookings.filter((booking) => SEATED.includes(booking.status)).length,
    waiting: row.bookings.filter((booking) => booking.status === 'waiting').length,
  };
}

function presentBooking(row: { id: string; memberId: string; status: string; createdAt: Date; member: { fullName: string } }) {
  return { id: row.id, memberId: row.memberId, fullName: row.member.fullName, status: row.status, createdAt: row.createdAt.toISOString() };
}

function memberFrom(body: object): string {
  const memberId = (body as { memberId?: unknown }).memberId;
  if (typeof memberId !== 'string') throw new NotFoundException(MEMBER_NOT_FOUND);
  return memberId;
}

function utcDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
