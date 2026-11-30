import { BadRequestException } from '@nestjs/common';

export const APP_INVALID = 'Member app values are not valid';
export const MODULES = ['workouts', 'diet', 'membership', 'attendance', 'announcements', 'communication'] as const;

const COLOR = /^#[0-9a-f]{6}$/i;

export function parseBranding(body: object) {
  const record = body as { appName?: unknown; primaryColor?: unknown; accentColor?: unknown };
  const values: { appName?: string | null; primaryColor?: string | null; accentColor?: string | null } = {};
  if (record.appName !== undefined) values.appName = record.appName === null ? null : text(record.appName, 40) ?? invalid();
  if (record.primaryColor !== undefined) values.primaryColor = color(record.primaryColor);
  if (record.accentColor !== undefined) values.accentColor = color(record.accentColor);
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseModules(body: object) {
  return flags(body, MODULES);
}

export function parseWorkout(body: object) {
  return flags(body, ['showInstructions', 'showMedia'] as const);
}

export function parseDiet(body: object) {
  return flags(body, ['showPortions'] as const);
}

export function parseMembership(body: object) {
  return flags(body, ['showPrice', 'showBenefits', 'showExpiry'] as const);
}

export function parseAttendance(body: object) {
  return flags(body, ['qrEnabled'] as const);
}

export function parseContent(body: object) {
  const record = body as { welcomeTitle?: unknown; welcomeBody?: unknown; supportNote?: unknown };
  const values: { welcomeTitle?: string | null; welcomeBody?: string | null; supportNote?: string | null } = {};
  if (record.welcomeTitle !== undefined) values.welcomeTitle = nullable(record.welcomeTitle, 80);
  if (record.welcomeBody !== undefined) values.welcomeBody = nullable(record.welcomeBody, 500);
  if (record.supportNote !== undefined) values.supportNote = nullable(record.supportNote, 200);
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseAnnouncement(body: object, partial: boolean) {
  const record = body as { title?: unknown; body?: unknown; published?: unknown };
  const values: { title?: string; body?: string; published?: boolean } = {};
  if (record.title !== undefined) {
    const title = text(record.title, 80);
    if (!title) invalid();
    values.title = title;
  }
  if (record.body !== undefined) {
    const copy = text(record.body, 500);
    if (!copy) invalid();
    values.body = copy;
  }
  if (record.published !== undefined) {
    if (typeof record.published !== 'boolean') invalid();
    values.published = record.published;
  }
  if (!partial && (values.title === undefined || values.body === undefined)) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  return values;
}

export function parseNotification(body: object) {
  const record = body as { title?: unknown; body?: unknown };
  const title = text(record.title, 80);
  const copy = text(record.body, 200);
  if (!title || !copy) invalid();
  return { title, body: copy };
}

export function parseAppMessage(body: object) {
  const copy = text((body as { body?: unknown }).body, 500);
  if (!copy) invalid();
  return copy;
}

function flags<T extends string>(body: object, keys: readonly T[]) {
  const record = body as Record<string, unknown>;
  const values: Partial<Record<T, boolean>> = {};
  for (const key of keys) {
    if (record[key] !== undefined) {
      if (typeof record[key] !== 'boolean') invalid();
      values[key] = record[key] as boolean;
    }
  }
  if (Object.keys(values).length === 0) invalid();
  return values;
}

function nullable(value: unknown, max: number): string | null {
  if (value === null) return null;
  const parsed = text(value, max);
  if (!parsed) invalid();
  return parsed;
}

function color(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !COLOR.test(value)) invalid();
  return value.toLowerCase();
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function invalid(): never {
  throw new BadRequestException(APP_INVALID);
}
