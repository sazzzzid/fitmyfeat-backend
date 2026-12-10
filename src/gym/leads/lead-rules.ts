import { BadRequestException } from '@nestjs/common';

export const LEAD_INVALID = 'Lead values are not valid';
export const LEAD_NOT_FOUND = 'Lead was not found';
export const LEAD_CLOSED = 'Lead is closed';
export const WEBSITE_NOT_FOUND = 'Website was not found';
export const FOLLOW_UP_NOT_FOUND = 'Follow-up was not found';
export const FOLLOW_UP_DONE = 'Follow-up is already complete';
export const TRIAL_NOT_FOUND = 'Trial was not found';

export const LEAD_SOURCES = ['manual', 'website', 'walk_in'] as const;
export const LEAD_STAGES = ['new', 'contacted', 'trial', 'converted', 'lost'] as const;
export const TRIAL_STATUSES = ['scheduled', 'attended', 'missed', 'cancelled'] as const;
const CLOSED = new Set(['converted', 'lost']);
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type LeadSource = (typeof LEAD_SOURCES)[number];
export type LeadStage = (typeof LEAD_STAGES)[number];

export function leadOverview(stages: string[]) {
  return {
    recorded: true as const,
    enquiries: stages.filter((stage) => stage !== 'converted' && stage !== 'lost').length,
    conversions: stages.filter((stage) => stage === 'converted').length,
  };
}

export function conversionReport(leads: Array<{ stage: string; source: string }>) {
  const byStage = Object.fromEntries(LEAD_STAGES.map((stage) => [stage, 0])) as Record<LeadStage, number>;
  const bySource = Object.fromEntries(LEAD_SOURCES.map((source) => [source, 0])) as Record<LeadSource, number>;
  for (const lead of leads) {
    if (isStage(lead.stage)) byStage[lead.stage] += 1;
    if (isSource(lead.source)) bySource[lead.source] += 1;
  }
  const total = leads.length;
  return {
    total,
    converted: byStage.converted,
    conversionPercent: total === 0 ? 0 : Math.round((byStage.converted * 100) / total),
    byStage,
    bySource,
  };
}

export function isClosed(stage: string): boolean {
  return CLOSED.has(stage);
}

export function parseLead(body: object, website: true): {
  fullName: string;
  contact: string;
  source: 'website';
  note: string | null;
  subdomain: string;
};
export function parseLead(body: object, website: false): {
  fullName: string;
  contact: string;
  source: LeadSource;
  note: string | null;
  subdomain: null;
};
export function parseLead(body: object, website: boolean) {
  const record = body as { fullName?: unknown; contact?: unknown; source?: unknown; note?: unknown; subdomain?: unknown };
  const fullName = text(record.fullName, 80);
  const contact = text(record.contact, 80);
  const note = record.note === undefined ? null : text(record.note, 200);
  if (!fullName || !contact) throw invalid();
  if (website) {
    if (typeof record.subdomain !== 'string' || !LABEL.test(record.subdomain)) throw invalid();
    return { fullName, contact, source: 'website' as const, note, subdomain: record.subdomain };
  }
  if (!isSource(record.source)) throw invalid();
  return { fullName, contact, source: record.source, note, subdomain: null as null };
}

export function parseLeadUpdate(body: object) {
  const record = body as { fullName?: unknown; contact?: unknown; stage?: unknown; lostReason?: unknown; memberId?: unknown };
  const values: { fullName?: string; contact?: string; stage?: LeadStage; lostReason?: string | null; memberId?: string | null } = {};
  if (record.fullName !== undefined) {
    const fullName = text(record.fullName, 80);
    if (!fullName) throw invalid();
    values.fullName = fullName;
  }
  if (record.contact !== undefined) {
    const contact = text(record.contact, 80);
    if (!contact) throw invalid();
    values.contact = contact;
  }
  if (record.stage !== undefined) {
    if (!isStage(record.stage)) throw invalid();
    values.stage = record.stage;
  }
  if (record.lostReason !== undefined) {
    values.lostReason = record.lostReason === null ? null : text(record.lostReason, 200);
    if (record.lostReason !== null && values.lostReason === null) throw invalid();
  }
  if (record.memberId !== undefined) {
    values.memberId = record.memberId === null ? null : uuid(record.memberId);
  }
  if (Object.keys(values).length === 0) throw invalid();
  return values;
}

export function parseFollowUp(body: object) {
  const record = body as { dueOn?: unknown; note?: unknown };
  const note = text(record.note, 200);
  if (!note) throw invalid();
  return { dueOn: day(record.dueOn), note };
}

export function parseTrial(body: object) {
  const record = body as { trialOn?: unknown; note?: unknown };
  const note = record.note === undefined ? null : text(record.note, 200);
  if (record.note !== undefined && note === null) throw invalid();
  return { trialOn: day(record.trialOn), note };
}

export function parseTrialUpdate(body: object) {
  const record = body as { status?: unknown; note?: unknown };
  if (typeof record.status !== 'string' || !(TRIAL_STATUSES as readonly string[]).includes(record.status)) throw invalid();
  const note = record.note === undefined ? undefined : record.note === null ? null : text(record.note, 200);
  if (record.note !== undefined && record.note !== null && note === null) throw invalid();
  return { status: record.status, note };
}

export function parseNote(body: object): string {
  const note = text((body as { body?: unknown }).body, 200);
  if (!note) throw invalid();
  return note;
}

export function parseAssignee(body: object): string | null {
  const staffId = (body as { staffId?: unknown }).staffId;
  if (staffId === null) return null;
  return uuid(staffId);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw invalid();
  }
  return value;
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) throw invalid();
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw invalid();
  return value;
}

function isSource(value: unknown): value is LeadSource {
  return typeof value === 'string' && (LEAD_SOURCES as readonly string[]).includes(value);
}

function isStage(value: unknown): value is LeadStage {
  return typeof value === 'string' && (LEAD_STAGES as readonly string[]).includes(value);
}

function invalid(): never {
  throw new BadRequestException(LEAD_INVALID);
}
