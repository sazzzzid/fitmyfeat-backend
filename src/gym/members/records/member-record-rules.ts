import { BadRequestException } from '@nestjs/common';

export const RECORD_INVALID = 'Member values are not valid';
export const DOCUMENT_INVALID = 'Member document must be a file';
export const DOCUMENT_LIMIT = 'Document limit reached';
export const DOCUMENT_NOT_FOUND = 'Document was not found';
export const TRANSFER_UNAVAILABLE = 'Branch transfer is not available';

export const ACCOUNT_STATUSES = ['active', 'inactive', 'suspended'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const MEMBER_GENDERS = ['male', 'female', 'other'] as const;
export type MemberGenderName = (typeof MEMBER_GENDERS)[number];

const TAG = /^[\w .,&-]{1,40}$/;
const IMPORT_LIMIT = 100;
export const DOCUMENT_LIMIT_COUNT = 10;

export function parseTags(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 10) {
    throw invalid();
  }
  const tags = value.map((item) => {
    if (typeof item !== 'string' || !TAG.test(item) || !/\S/.test(item)) {
      throw invalid();
    }
    return item;
  });
  if (new Set(tags).size !== tags.length) {
    throw invalid();
  }
  return tags;
}

export function parseAccountStatus(value: unknown): AccountStatus {
  if (typeof value === 'string' && (ACCOUNT_STATUSES as readonly string[]).includes(value)) {
    return value as AccountStatus;
  }
  throw invalid();
}

export function parseGender(value: unknown): MemberGenderName {
  if (typeof value === 'string' && (MEMBER_GENDERS as readonly string[]).includes(value)) {
    return value as MemberGenderName;
  }
  throw invalid();
}

export function parseNoteBody(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 1000) {
    throw invalid();
  }
  return value;
}

export interface ImportRow {
  fullName: string;
  contact: string;
  gender: MemberGenderName;
  notes: string | null;
  tags: string[];
  allowDuplicateContact: boolean;
}

export function parseImport(body: object): ImportRow[] {
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.members) || record.members.length < 1 || record.members.length > IMPORT_LIMIT) {
    throw invalid();
  }
  if (record.allowDuplicateContact !== undefined && typeof record.allowDuplicateContact !== 'boolean') {
    throw invalid();
  }
  const allow = record.allowDuplicateContact === true;
  return record.members.map((row) => {
    if (typeof row !== 'object' || row === null) {
      throw invalid();
    }
    const item = row as Record<string, unknown>;
    return {
      fullName: requiredText(item.fullName, 100),
      contact: requiredText(item.contact, 254),
      gender: parseGender(item.gender),
      notes: item.notes === undefined || item.notes === null ? null : requiredText(item.notes, 1000),
      tags: item.tags === undefined ? [] : parseTags(item.tags),
      allowDuplicateContact: allow,
    };
  });
}

export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

function requiredText(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^ \t\r\n]/.test(value)) {
    throw invalid();
  }
  return value;
}

function invalid(): BadRequestException {
  return new BadRequestException(RECORD_INVALID);
}
