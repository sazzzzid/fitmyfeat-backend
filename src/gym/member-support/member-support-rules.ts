import { BadRequestException } from '@nestjs/common';

export const SUPPORT_INVALID = 'Support values are not valid';
export const KINDS = ['complaint', 'request'] as const;
export const PRIORITIES = ['low', 'normal', 'high'] as const;
export const OPEN_STATUSES = ['in_progress', 'closed'] as const;

export function parseIssue(body: object) {
  const record = body as { memberId?: unknown; kind?: unknown; subject?: unknown; body?: unknown; priority?: unknown };
  const priority = record.priority === undefined ? 'normal' : choice(PRIORITIES, record.priority);
  return {
    memberId: uuid(record.memberId),
    kind: choice(KINDS, record.kind),
    subject: required(text(record.subject, 80)),
    body: required(text(record.body, 1000)),
    priority,
  };
}

export function parseIssueUpdate(body: object) {
  const record = body as { status?: unknown; priority?: unknown };
  const values: { status?: string; priority?: string } = {};
  if (record.status !== undefined) values.status = choice(OPEN_STATUSES, record.status);
  if (record.priority !== undefined) values.priority = choice(PRIORITIES, record.priority);
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseResolution(body: object) {
  const record = body as { resolution?: unknown };
  return { resolution: required(text(record.resolution, 500)) };
}

export function parseNote(body: object) {
  const record = body as { body?: unknown };
  return { body: required(text(record.body, 500)) };
}

export function parseFeedback(body: object) {
  const record = body as { memberId?: unknown; rating?: unknown; body?: unknown };
  return { memberId: uuid(record.memberId), rating: integer(record.rating, 1, 5), body: required(text(record.body, 500)) };
}

export function parseTrainerMessage(body: object) {
  const record = body as { staffId?: unknown; body?: unknown };
  return { staffId: uuid(record.staffId), body: required(text(record.body, 500)) };
}

export function parseNotice(body: object, partial: boolean) {
  const record = body as { title?: unknown; body?: unknown; published?: unknown };
  const values: { title?: string; body?: string; published?: boolean } = {};
  if (record.title !== undefined) values.title = required(text(record.title, 80));
  if (record.body !== undefined) values.body = required(text(record.body, 500));
  if (record.published !== undefined) {
    if (typeof record.published !== 'boolean') invalid();
    values.published = record.published;
  }
  if (!partial && (values.title === undefined || values.body === undefined)) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  return values;
}

function choice(list: readonly string[], value: unknown): string {
  if (typeof value !== 'string' || !list.includes(value)) invalid();
  return value;
}

function required<T>(value: T | null): T {
  if (value === null) invalid();
  return value;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function integer(value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) invalid();
  return value as number;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) invalid();
  return value;
}

function invalid(): never {
  throw new BadRequestException(SUPPORT_INVALID);
}
