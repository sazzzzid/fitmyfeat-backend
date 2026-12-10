import { BadRequestException } from '@nestjs/common';

export const MARKETING_INVALID = 'Marketing values are not valid';
export const CHANNELS = ['whatsapp', 'sms', 'email'] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseChannels(body: object) {
  return flags(body, ['whatsapp', 'sms', 'email'] as const);
}

export function parseReferralProgram(body: object) {
  const record = body as { enabled?: unknown; rewardPoints?: unknown };
  const values: { referralEnabled?: boolean; referralPoints?: number } = {};
  if (record.enabled !== undefined) {
    if (typeof record.enabled !== 'boolean') invalid();
    values.referralEnabled = record.enabled;
  }
  if (record.rewardPoints !== undefined) {
    if (!Number.isInteger(record.rewardPoints) || (record.rewardPoints as number) < 0 || (record.rewardPoints as number) > 10000) invalid();
    values.referralPoints = record.rewardPoints as number;
  }
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseOffer(body: object, partial: boolean) {
  const record = body as { name?: unknown; description?: unknown; percentOff?: unknown; startsOn?: unknown; endsOn?: unknown; active?: unknown };
  const values: { name?: string; description?: string | null; percentOff?: number; startsOn?: Date | null; endsOn?: Date | null; active?: boolean } = {};
  if (record.name !== undefined) {
    const name = text(record.name, 80);
    if (!name) invalid();
    values.name = name;
  }
  if (record.description !== undefined) values.description = record.description === null ? null : text(record.description, 300) ?? invalid();
  if (record.percentOff !== undefined) values.percentOff = percent(record.percentOff);
  if (record.startsOn !== undefined) values.startsOn = record.startsOn === null ? null : utcDate(day(record.startsOn));
  if (record.endsOn !== undefined) values.endsOn = record.endsOn === null ? null : utcDate(day(record.endsOn));
  if (record.active !== undefined) {
    if (typeof record.active !== 'boolean') invalid();
    values.active = record.active;
  }
  if (!partial && (values.name === undefined || values.percentOff === undefined)) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  const start = values.startsOn === undefined ? undefined : values.startsOn;
  const end = values.endsOn === undefined ? undefined : values.endsOn;
  if (start && end && end < start) invalid();
  return values;
}

export function parseCoupon(body: object) {
  const record = body as { code?: unknown; percentOff?: unknown; maxUses?: unknown };
  const code = typeof record.code === 'string' ? record.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{3,20}$/.test(code)) invalid();
  const maxUses = record.maxUses === undefined || record.maxUses === null ? null : integer(record.maxUses, 1, 10000);
  return { code, percentOff: percent(record.percentOff), maxUses };
}

export function parsePerson(body: object) {
  const record = body as { referredName?: unknown; referredContact?: unknown };
  const referredName = text(record.referredName, 80);
  const referredContact = text(record.referredContact, 80);
  if (!referredName || !referredContact) invalid();
  return { referredName, referredContact };
}

export function parseReminder(body: object, prefix: 'renewal' | 'birthday') {
  const record = body as { enabled?: unknown; daysBefore?: unknown; channel?: unknown; body?: unknown };
  const values: Record<string, unknown> = {};
  if (record.enabled !== undefined) {
    if (typeof record.enabled !== 'boolean') invalid();
    values[`${prefix}Enabled`] = record.enabled;
  }
  if (prefix === 'renewal' && record.daysBefore !== undefined) values.renewalDays = integer(record.daysBefore, 1, 30);
  if (record.channel !== undefined) {
    if (!isChannel(record.channel)) invalid();
    values[`${prefix}Channel`] = record.channel;
  }
  if (record.body !== undefined) values[`${prefix}Body`] = record.body === null ? null : text(record.body, 500) ?? invalid();
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseCampaign(body: object) {
  const record = body as { name?: unknown; channel?: unknown; body?: unknown; audience?: unknown };
  const name = text(record.name, 80);
  const copy = text(record.body, 500);
  if (!name || !copy || !isChannel(record.channel)) invalid();
  return { name, channel: record.channel, body: copy, audience: record.audience };
}

export function parseBirthday(body: object) {
  const record = body as { month?: unknown; day?: unknown };
  const month = integer(record.month, 1, 12);
  const day = integer(record.day, 1, 31);
  const probe = new Date(Date.UTC(2024, month - 1, day));
  if (probe.getUTCMonth() !== month - 1) invalid();
  return { month, day };
}

export function parsePoints(body: object): number {
  const points = integer((body as { points?: unknown }).points, -10000, 10000);
  if (points === 0) invalid();
  return points;
}

export function parseChallenge(body: object) {
  const record = body as { name?: unknown; goal?: unknown; startsOn?: unknown; endsOn?: unknown };
  const name = text(record.name, 80);
  const goal = text(record.goal, 200);
  const startsOn = day(record.startsOn);
  const endsOn = day(record.endsOn);
  if (!name || !goal || endsOn < startsOn) invalid();
  return { name, goal, startsOn: utcDate(startsOn), endsOn: utcDate(endsOn) };
}

export function parseProgress(body: object): number {
  return integer((body as { progress?: unknown }).progress, 0, 100000);
}

export function parseReward(body: object) {
  const record = body as { name?: unknown; pointsCost?: unknown };
  const name = text(record.name, 80);
  if (!name) invalid();
  return { name, pointsCost: integer(record.pointsCost, 1, 100000) };
}

export function isChannel(value: unknown): value is (typeof CHANNELS)[number] {
  return typeof value === 'string' && (CHANNELS as readonly string[]).includes(value);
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

function percent(value: unknown): number {
  return integer(value, 1, 100);
}

function integer(value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) invalid();
  return value as number;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) invalid();
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid();
  return value;
}

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function invalid(): never {
  throw new BadRequestException(MARKETING_INVALID);
}
