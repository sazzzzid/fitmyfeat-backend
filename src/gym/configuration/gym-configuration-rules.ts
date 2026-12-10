import { BadRequestException } from '@nestjs/common';
import { isValidEmailAddress } from '../../shared/http/validation/email-address.js';

export const CONFIG_INVALID = 'Gym configuration is not valid';
export const BRANCH_LIMIT = 'Branch limit reached';
export const BRANCH_HAS_MEMBERS = 'Branch has members';
export const HOLIDAY_USED = 'Holiday date is already used';
export const BRANCH_NOT_FOUND = 'Branch was not found';
export const HOLIDAY_NOT_FOUND = 'Holiday was not found';
export const CONFIG_ARCHIVED = 'Gym configuration cannot be changed';

const COLOR = /^#[0-9a-f]{6}$/i;
const CLOCK = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const FACILITY = /^[\w .,&-]{1,40}$/;
const SETTING_KEY = /^[a-z0-9_]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ConfigurationUpdate {
  phone?: string | null;
  publicEmail?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  primaryColor?: string;
  accentColor?: string;
  policies?: string | null;
  facilities?: string[];
  settings?: Record<string, string>;
}

export function parseConfiguration(body: object): ConfigurationUpdate {
  const record = body as Record<string, unknown>;
  const values: ConfigurationUpdate = {};
  assignNullable(values, 'phone', record.phone, (value) => value.length >= 1 && value.length <= 40 && /\S/.test(value));
  assignNullable(values, 'publicEmail', record.publicEmail, isValidEmailAddress);
  assignNullable(values, 'openingTime', record.openingTime, (value) => CLOCK.test(value));
  assignNullable(values, 'closingTime', record.closingTime, (value) => CLOCK.test(value));
  assignColor(values, 'primaryColor', record.primaryColor);
  assignColor(values, 'accentColor', record.accentColor);
  assignNullable(values, 'policies', record.policies, (value) => value.length >= 1 && value.length <= 4000 && /\S/.test(value));
  if (record.facilities !== undefined) {
    values.facilities = parseFacilities(record.facilities);
  }
  if (record.settings !== undefined) {
    values.settings = parseSettings(record.settings);
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function parseHoliday(body: object) {
  const record = body as Record<string, unknown>;
  const name = text(record.name, 80);
  if (typeof record.holidayOn !== 'string' || !DATE.test(record.holidayOn) || Number.isNaN(Date.parse(`${record.holidayOn}T00:00:00.000Z`))) {
    throw invalid();
  }
  let note: string | null = null;
  if (record.note !== undefined && record.note !== null) {
    note = text(record.note, 200);
  }
  return { name, holidayOn: new Date(`${record.holidayOn}T00:00:00.000Z`), note };
}

export function parseBranch(body: object) {
  const record = body as Record<string, unknown>;
  const name = text(record.name, 80);
  const address = text(record.address, 200);
  let phone: string | null = null;
  if (record.phone !== undefined && record.phone !== null) {
    phone = text(record.phone, 40);
  }
  const isPrimary = record.isPrimary === undefined ? false : record.isPrimary;
  if (typeof isPrimary !== 'boolean') {
    throw invalid();
  }
  return { name, address, phone, isPrimary };
}

export function branchAllowed(existing: number, maxBranches: number | null): boolean {
  return maxBranches === null || existing < maxBranches;
}

function parseFacilities(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) {
    throw invalid();
  }
  const facilities = value.map((item) => {
    if (typeof item !== 'string' || !FACILITY.test(item) || !/\S/.test(item)) {
      throw invalid();
    }
    return item;
  });
  if (new Set(facilities).size !== facilities.length) {
    throw invalid();
  }
  return facilities;
}

function parseSettings(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalid();
  }
  const entries = Object.entries(value);
  if (entries.length > 20) {
    throw invalid();
  }
  const settings: Record<string, string> = {};
  for (const [key, entry] of entries) {
    if (!SETTING_KEY.test(key) || typeof entry !== 'string' || entry.length < 1 || entry.length > 200) {
      throw invalid();
    }
    settings[key] = entry;
  }
  return settings;
}

function assignNullable(
  values: ConfigurationUpdate,
  key: 'phone' | 'publicEmail' | 'openingTime' | 'closingTime' | 'policies',
  value: unknown,
  valid: (value: string) => boolean,
) {
  if (value === undefined) {
    return;
  }
  if (value === null) {
    values[key] = null;
    return;
  }
  if (typeof value !== 'string' || !valid(value)) {
    throw invalid();
  }
  values[key] = value;
}

function assignColor(values: ConfigurationUpdate, key: 'primaryColor' | 'accentColor', value: unknown) {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'string' || !COLOR.test(value)) {
    throw invalid();
  }
  values[key] = value.toLowerCase();
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function invalid(): BadRequestException {
  return new BadRequestException(CONFIG_INVALID);
}
