import { BadRequestException } from '@nestjs/common';

export const SUPPORT_INVALID = 'Support values are not valid';
export const TICKET_NOT_FOUND = 'Ticket was not found';
export const ASSIGNEE_NOT_STAFF = 'Assignee is not support staff';
export const USER_NOT_FOUND = 'User was not found';
export const ARTICLE_NOT_FOUND = 'Article was not found';
export const ARTICLE_CODE_USED = 'Article code is already used';
export const RELEASE_NOT_FOUND = 'Release note was not found';
export const RELEASE_VERSION_USED = 'Release version is already used';
export const ANNOUNCEMENT_NOT_FOUND = 'Announcement was not found';
export const FEEDBACK_NOT_FOUND = 'Feedback was not found';
export const FEEDBACK_CONFLICT = 'Feedback status does not allow this change';

const TITLE = /^.{1,120}$/;
const TICKET_BODY = /^.{1,2000}$/;
const NOTE = /^.{1,1000}$/;
const ARTICLE_BODY = /^.{1,8000}$/;
const RELEASE_BODY = /^.{1,4000}$/;
const CODE = /^[a-z0-9-]{1,40}$/;
const VERSION = /^[A-Za-z0-9._-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ONBOARDING_STEPS = ['account', 'profile', 'subscription', 'staff', 'website'] as const;
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const TICKET_STATUSES = ['open', 'waiting', 'resolved', 'closed'] as const;
export const FEEDBACK_STATUSES = ['reviewed', 'archived'] as const;

export function isSupportStaff(role: { supportAccess: boolean; platformAccess: boolean }): boolean {
  return role.supportAccess || role.platformAccess;
}

export function parseTicketCreate(body: object) {
  const record = body as Record<string, unknown>;
  return {
    gymId: uuid(record.gymId),
    subject: text(record.subject, TITLE),
    body: text(record.body, TICKET_BODY),
    priority: choice(record.priority ?? 'normal', TICKET_PRIORITIES),
  };
}

export function parseTicketUpdate(body: object) {
  const record = body as Record<string, unknown>;
  const values: { priority?: (typeof TICKET_PRIORITIES)[number]; status?: (typeof TICKET_STATUSES)[number] } = {};
  if (record.priority !== undefined) {
    values.priority = choice(record.priority, TICKET_PRIORITIES);
  }
  if (record.status !== undefined) {
    values.status = choice(record.status, TICKET_STATUSES);
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function parseAssign(body: object) {
  return { assigneeUserId: uuid((body as Record<string, unknown>).assigneeUserId) };
}

export function parseNote(body: object) {
  return { body: text((body as Record<string, unknown>).body, NOTE) };
}

export function parseOnboarding(body: object) {
  const record = body as Record<string, unknown>;
  return {
    step: choice(record.step, ONBOARDING_STEPS),
    status: choice(record.status, ['pending', 'done'] as const),
  };
}

export function parseAnnouncement(body: object) {
  const record = body as Record<string, unknown>;
  return { title: text(record.title, TITLE), body: text(record.body, TICKET_BODY) };
}

export function parseRelease(body: object) {
  const record = body as Record<string, unknown>;
  if (typeof record.version !== 'string' || !VERSION.test(record.version)) {
    throw invalid();
  }
  return {
    version: record.version,
    title: text(record.title, TITLE),
    body: text(record.body, RELEASE_BODY),
  };
}

export function parseArticle(body: object) {
  const record = body as Record<string, unknown>;
  if (typeof record.code !== 'string' || !CODE.test(record.code)) {
    throw invalid();
  }
  return { code: record.code, title: text(record.title, TITLE), body: text(record.body, ARTICLE_BODY) };
}

export function parseArticleUpdate(body: object) {
  const record = body as Record<string, unknown>;
  const values: { title?: string; body?: string; status?: 'draft' | 'published' } = {};
  if (record.title !== undefined) {
    values.title = text(record.title, TITLE);
  }
  if (record.body !== undefined) {
    values.body = text(record.body, ARTICLE_BODY);
  }
  if (record.status !== undefined) {
    values.status = choice(record.status, ['draft', 'published'] as const);
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function parseFeedback(body: object) {
  const record = body as Record<string, unknown>;
  if (typeof record.rating !== 'number' || !Number.isInteger(record.rating) || record.rating < 1 || record.rating > 5) {
    throw invalid();
  }
  return { gymId: uuid(record.gymId), rating: record.rating, comment: text(record.comment, NOTE) };
}

export function parseFeedbackStatus(body: object) {
  return { status: choice((body as Record<string, unknown>).status, FEEDBACK_STATUSES) };
}

export function feedbackChangeAllowed(current: string, next: string): boolean {
  if (current === 'new') {
    return next === 'reviewed' || next === 'archived';
  }
  return current === 'reviewed' && next === 'archived';
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw invalid();
  }
  return value;
}

function text(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value) || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== 'string' || !choices.includes(value as T)) {
    throw invalid();
  }
  return value as T;
}

function invalid(): BadRequestException {
  return new BadRequestException(SUPPORT_INVALID);
}
