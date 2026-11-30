import { BadRequestException } from '@nestjs/common';

export const AUDIT_INVALID = 'Audit values are not valid';
export const SESSION_NOT_FOUND = 'Session was not found';
export const FAILURE_ALERT_COUNT = 5;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const AUDIT_CATEGORIES = [
  'platform',
  'organization',
  'permission',
  'tenant',
  'subscription',
  'support',
  'admin',
] as const;

export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

const LOGIN_RESULTS = ['success', 'invalid_credentials', 'disabled', 'locked'] as const;

export function parseCategory(value: unknown): AuditCategory {
  if (value === undefined) {
    return 'admin';
  }
  if (typeof value !== 'string' || !AUDIT_CATEGORIES.includes(value as AuditCategory)) {
    throw new BadRequestException(AUDIT_INVALID);
  }
  return value as AuditCategory;
}

export function parseLoginResult(value: unknown): (typeof LOGIN_RESULTS)[number] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || !LOGIN_RESULTS.includes(value as (typeof LOGIN_RESULTS)[number])) {
    throw new BadRequestException(AUDIT_INVALID);
  }
  return value as (typeof LOGIN_RESULTS)[number];
}

export function parseResourceId(value: string): string {
  if (!UUID.test(value)) {
    throw new BadRequestException(AUDIT_INVALID);
  }
  return value;
}

export function isRepeatedFailure(count: number): boolean {
  return count >= FAILURE_ALERT_COUNT;
}
