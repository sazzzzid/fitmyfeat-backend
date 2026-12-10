import { BadRequestException } from '@nestjs/common';

export const ATTENDANCE_INVALID = 'Attendance values are not valid';
export const ATTENDANCE_DUPLICATE = 'Attendance is already recorded';
export const NOT_CHECKED_IN = 'Member is not checked in';
export const MEMBERSHIP_REQUIRED = 'Membership is not in effect';
export const ACCOUNT_INACTIVE = 'Member account is inactive';
export const ACCOUNT_SUSPENDED = 'Member account is suspended';
export const VISIT_NOT_FOUND = 'Attendance was not found';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
export const DUPLICATE_WINDOW_MS = 120_000;

export function utcDay(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function parseDay(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  return value;
}

export function parseMonth(value: unknown): string {
  if (typeof value !== 'string' || !MONTH.test(value)) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  const date = new Date(`${value}-01T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 7) !== value) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  return value;
}

export function dayRange(day: string): { start: Date; end: Date } {
  const start = new Date(`${day}T00:00:00.000Z`);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export function monthRange(month: string): { start: Date; end: Date } {
  const start = new Date(`${month}-01T00:00:00.000Z`);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { start, end };
}

export function isDuplicate(lastCheckIn: Date | null, now: Date): boolean {
  return lastCheckIn !== null && now.getTime() - lastCheckIn.getTime() < DUPLICATE_WINDOW_MS;
}

export function attendanceSummary(
  visits: readonly { memberId: string; checkedInAt: Date }[],
  now: Date,
) {
  const today = utcDay(now);
  const month = today.slice(0, 7);
  const byDay = new Map<string, Set<string>>();
  for (const visit of visits) {
    const day = utcDay(visit.checkedInAt);
    if (!day.startsWith(month)) {
      continue;
    }
    const members = byDay.get(day) ?? new Set<string>();
    members.add(visit.memberId);
    byDay.set(day, members);
  }
  const days: { day: string; present: number }[] = [];
  const cursor = new Date(`${month}-01T00:00:00.000Z`);
  while (utcDay(cursor) <= today) {
    const day = utcDay(cursor);
    days.push({ day, present: byDay.get(day)?.size ?? 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { recorded: true as const, today: byDay.get(today)?.size ?? 0, month: days };
}

export function parseCorrection(body: object): { checkedInAt?: Date; checkedOutAt?: Date | null; note?: string | null } {
  const record = body as Record<string, unknown>;
  const values: { checkedInAt?: Date; checkedOutAt?: Date | null; note?: string | null } = {};
  if (record.checkedInAt !== undefined) {
    values.checkedInAt = parseTime(record.checkedInAt);
  }
  if (record.checkedOutAt !== undefined) {
    values.checkedOutAt = record.checkedOutAt === null ? null : parseTime(record.checkedOutAt);
  }
  if (record.note !== undefined) {
    if (record.note !== null && (typeof record.note !== 'string' || record.note.length < 1 || record.note.length > 200 || !/\S/.test(record.note))) {
      throw new BadRequestException(ATTENDANCE_INVALID);
    }
    values.note = record.note === null ? null : record.note;
  }
  if (Object.keys(values).length === 0) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  return values;
}

function parseTime(value: unknown): Date {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new BadRequestException(ATTENDANCE_INVALID);
  }
  return new Date(value);
}
