import { BadRequestException } from '@nestjs/common';

export const OPERATIONS_INVALID = 'Operations values are not valid';
export const BACKUP_NOT_FOUND = 'Backup was not found';
export const RESTORE_NOT_FOUND = 'Restore was not found';
export const RESTORE_CONFLICT = 'Restore status does not allow this change';
export const INCIDENT_NOT_FOUND = 'Incident was not found';
export const INCIDENT_CONFLICT = 'Incident status does not allow this change';
export const RESTORE_CONFIRMATION = 'RESTORE';

const LABEL = /^.{1,80}$/;
const NOTE = /^.{1,200}$/;
const SUMMARY = /^.{1,500}$/;
const MESSAGE = /^.{1,300}$/;
const PATH = /^.{1,256}$/;
const VERSION = /^[A-Za-z0-9._-]{1,40}$/;

export const JOB_CATALOG = [
  { code: 'daily_reminders', schedule: '0 0 * * *', timeZone: 'UTC' },
] as const;

export function queueSnapshot() {
  return {
    driver: 'none' as const,
    status: 'not_configured' as const,
    waiting: 0,
    active: 0,
    failed: 0,
  };
}

export function redisSnapshot(env: NodeJS.ProcessEnv = process.env) {
  const configured = typeof env.REDIS_URL === 'string' && env.REDIS_URL.length > 0;
  return configured
    ? { status: 'not_checked' as const, configured: true }
    : { status: 'not_configured' as const, configured: false };
}

export function parseClientLog(body: object) {
  const record = body as Record<string, unknown>;
  const level = record.level;
  if (level !== 'info' && level !== 'warn' && level !== 'error') {
    throw invalid();
  }
  if (typeof record.message !== 'string' || !MESSAGE.test(record.message) || !/\S/.test(record.message)) {
    throw invalid();
  }
  let path: string | null = null;
  if (record.path !== undefined && record.path !== null) {
    if (typeof record.path !== 'string' || !PATH.test(record.path)) {
      throw invalid();
    }
    path = record.path;
  }
  return { level, message: record.message, path };
}

export function parseBackup(body: object) {
  const record = body as Record<string, unknown>;
  const label = requireText(record.label, LABEL);
  const status = record.status;
  if (status !== 'recorded' && status !== 'verified' && status !== 'failed') {
    throw invalid();
  }
  return { label, status, note: optionalNote(record.note) };
}

export function parseRestore(body: object) {
  const record = body as Record<string, unknown>;
  if (typeof record.backupId !== 'string' || !isUuid(record.backupId)) {
    throw invalid();
  }
  if (record.confirmation !== RESTORE_CONFIRMATION) {
    throw invalid();
  }
  return { backupId: record.backupId, note: optionalNote(record.note) };
}

export function parseDeployment(body: object) {
  const record = body as Record<string, unknown>;
  const environmentLabel = record.environmentLabel;
  if (environmentLabel !== 'staging' && environmentLabel !== 'production') {
    throw invalid();
  }
  if (typeof record.version !== 'string' || !VERSION.test(record.version)) {
    throw invalid();
  }
  return { environmentLabel, version: record.version, note: optionalNote(record.note) };
}

export function parseIncident(body: object) {
  const record = body as Record<string, unknown>;
  const title = requireText(record.title, LABEL);
  const severity = record.severity;
  if (severity !== 'info' && severity !== 'minor' && severity !== 'major') {
    throw invalid();
  }
  const summary = requireText(record.summary, SUMMARY);
  return { title, severity, summary };
}

function requireText(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value) || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function optionalNote(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || !NOTE.test(value) || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function invalid(): BadRequestException {
  return new BadRequestException(OPERATIONS_INVALID);
}
