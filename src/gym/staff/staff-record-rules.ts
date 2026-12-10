import { BadRequestException } from '@nestjs/common';

export const STAFF_RECORD_INVALID = 'Staff values are not valid';
export const NOT_TRAINER = 'Staff is not a trainer';
export const LEAVE_OVERLAP = 'Leave overlaps an existing request';
export const LEAVE_NOT_FOUND = 'Leave was not found';
export const LEAVE_CLOSED = 'Leave is already decided';
export const TRAINER_NOT_FOUND = 'Trainer was not found';

const CLOCK = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface ShiftInput {
  weekday: number;
  starts: string;
  ends: string;
}

export function parseProfile(body: object): { phone?: string | null; bio?: string | null } {
  const record = body as Record<string, unknown>;
  const values: { phone?: string | null; bio?: string | null } = {};
  if (record.phone !== undefined) {
    values.phone = record.phone === null ? null : text(record.phone, 40);
  }
  if (record.bio !== undefined) {
    values.bio = record.bio === null ? null : text(record.bio, 500);
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function parseShifts(body: object): ShiftInput[] {
  const shifts = (body as { shifts?: unknown }).shifts;
  if (!Array.isArray(shifts) || shifts.length > 7) {
    throw invalid();
  }
  const parsed = shifts.map((shift) => {
    const row = shift as Record<string, unknown>;
    if (typeof row.weekday !== 'number' || !Number.isInteger(row.weekday) || row.weekday < 0 || row.weekday > 6) {
      throw invalid();
    }
    if (typeof row.starts !== 'string' || !CLOCK.test(row.starts) || typeof row.ends !== 'string' || !CLOCK.test(row.ends) || row.ends <= row.starts) {
      throw invalid();
    }
    return { weekday: row.weekday, starts: row.starts, ends: row.ends };
  });
  if (new Set(parsed.map((shift) => shift.weekday)).size !== parsed.length) {
    throw invalid();
  }
  return parsed;
}

export function parseStaffAttendance(body: object): { day: string; status: 'present' | 'absent' } {
  const record = body as Record<string, unknown>;
  return {
    day: day(record.day),
    status: record.status === 'present' || record.status === 'absent' ? record.status : invalidStatus(),
  };
}

export function parseLeave(body: object): { startsOn: string; endsOn: string; reason: string } {
  const record = body as Record<string, unknown>;
  const startsOn = day(record.startsOn);
  const endsOn = day(record.endsOn);
  if (endsOn < startsOn) {
    throw invalid();
  }
  return { startsOn, endsOn, reason: text(record.reason, 200) };
}

export function overlaps(leftStart: string, leftEnd: string, rightStart: string, rightEnd: string): boolean {
  return leftStart <= rightEnd && rightStart <= leftEnd;
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) {
    throw invalid();
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw invalid();
  }
  return value;
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function invalidStatus(): never {
  throw invalid();
}

function invalid(): BadRequestException {
  return new BadRequestException(STAFF_RECORD_INVALID);
}
