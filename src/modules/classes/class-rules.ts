import { BadRequestException } from '@nestjs/common';

export const CLASS_INVALID = 'Class values are not valid';
export const CLASS_NOT_FOUND = 'Class was not found';
export const SESSION_NOT_FOUND = 'Class session was not found';
export const BOOKING_NOT_FOUND = 'Booking was not found';
export const CLASS_INACTIVE = 'Class is not active';
export const CLASS_FULL = 'Class is full';
export const BOOKING_EXISTS = 'Booking is already recorded';
export const BOOKING_CANCELLED = 'Booking is already cancelled';
export const BOOKING_APPROVED = 'Booking is already approved';
export const BOOKING_CLOSED = 'Booking cannot be cancelled';
export const BOOKING_NOT_APPROVED = 'Booking is not approved';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function upcomingClasses(
  slots: Array<{ name: string; weekday: number; starts: string }>,
  now: Date,
) {
  const upcoming: string[] = [];
  for (let offset = 0; offset < 7 && upcoming.length < 10; offset += 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    const day = date.toISOString().slice(0, 10);
    const clock = offset === 0 ? now.toISOString().slice(11, 16) : '00:00';
    const rows = slots
      .filter((slot) => slot.weekday === date.getUTCDay() && (offset > 0 || slot.starts >= clock))
      .sort((left, right) => left.starts.localeCompare(right.starts) || left.name.localeCompare(right.name));
    for (const slot of rows) {
      if (upcoming.length === 10) break;
      upcoming.push(`${slot.name} · ${day} ${slot.starts}`);
    }
  }
  return { recorded: true as const, upcoming };
}

export function parseClass(body: object, partial: boolean) {
  const record = body as { name?: unknown; description?: unknown; capacity?: unknown; trainerId?: unknown; active?: unknown };
  const values: { name?: string; description?: string | null; capacity?: number; trainerId?: string | null; active?: boolean } = {};
  if (record.name !== undefined) {
    const name = text(record.name, 80);
    if (!name) throw invalid();
    values.name = name;
  }
  if (record.description !== undefined) {
    values.description = record.description === null ? null : text(record.description, 500);
    if (record.description !== null && values.description === null) throw invalid();
  }
  if (record.capacity !== undefined) {
    if (!Number.isInteger(record.capacity) || (record.capacity as number) < 1 || (record.capacity as number) > 100) throw invalid();
    values.capacity = record.capacity as number;
  }
  if (record.trainerId !== undefined) values.trainerId = record.trainerId === null ? null : uuid(record.trainerId);
  if (record.active !== undefined) {
    if (typeof record.active !== 'boolean') throw invalid();
    values.active = record.active;
  }
  if (!partial && (values.name === undefined || values.capacity === undefined)) throw invalid();
  if (partial && Object.keys(values).length === 0) throw invalid();
  return values;
}

export function parseSlots(body: object) {
  const slots = (body as { slots?: unknown }).slots;
  if (!Array.isArray(slots) || slots.length > 14) throw invalid();
  const seen = new Set<string>();
  return slots.map((slot) => {
    const row = slot as { weekday?: unknown; starts?: unknown; ends?: unknown };
    if (!Number.isInteger(row.weekday) || (row.weekday as number) < 0 || (row.weekday as number) > 6) throw invalid();
    if (typeof row.starts !== 'string' || !TIME.test(row.starts) || typeof row.ends !== 'string' || !TIME.test(row.ends) || row.ends <= row.starts) {
      throw invalid();
    }
    const key = `${row.weekday}:${row.starts}`;
    if (seen.has(key)) throw invalid();
    seen.add(key);
    return { weekday: row.weekday as number, starts: row.starts, ends: row.ends };
  });
}

export function parseDay(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) throw invalid();
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw invalid();
  return value;
}

export function parseRange(from: unknown, to: unknown) {
  const start = parseDay(from);
  const end = parseDay(to);
  const days = (Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86_400_000;
  if (days < 0 || days > 30) throw invalid();
  return { from: start, to: end };
}

export function parseParticipation(body: object): 'attended' | 'missed' {
  const status = (body as { status?: unknown }).status;
  if (status !== 'attended' && status !== 'missed') throw invalid();
  return status;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalid();
  return value;
}

function invalid(): never {
  throw new BadRequestException(CLASS_INVALID);
}
