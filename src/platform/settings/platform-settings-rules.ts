import { BadRequestException } from '@nestjs/common';
import { isValidEmailAddress } from '../../shared/http/validation/email-address.js';

export const SETTINGS_INVALID = 'Platform settings are not valid';
export const SETTINGS_ID = 'platform';
export const REGISTRATION_CLOSED = 'Registration is closed';
export const RATE_LIMITED = 'Rate limit exceeded';

const NAME = /^.{1,80}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const URL = /^https?:\/\/[^\s]{1,180}$/;
const SENDER = /^[A-Za-z0-9]{1,11}$/;
const API_VERSION = /^v[0-9]{1,2}$/;

export interface PlatformSettingsValues {
  platformName: string;
  supportEmail: string | null;
  webUrl: string | null;
  appUrl: string | null;
  environmentLabel: 'staging' | 'production';
  allowRegistration: boolean;
  sessionMinutes: number;
  otpEnabled: boolean;
  otpLength: number;
  otpTtlMinutes: number;
  emailEnabled: boolean;
  emailProvider: 'none' | 'resend';
  emailFrom: string | null;
  smsEnabled: boolean;
  smsProvider: 'none' | 'msg91';
  smsSenderId: string | null;
  notifyByEmail: boolean;
  notifyBySms: boolean;
  maxUploadBytes: number;
  apiVersion: string;
  rateLimitPerMinute: number;
  maintenance: boolean;
  maintenanceMessage: string;
  locale: 'en' | 'hi';
  timeZone: string;
  brandName: string;
  primaryColor: string;
}

export function defaultSettings(): PlatformSettingsValues {
  return {
    platformName: 'FitMyFeat',
    supportEmail: null,
    webUrl: null,
    appUrl: null,
    environmentLabel: 'production',
    allowRegistration: true,
    sessionMinutes: 60,
    otpEnabled: false,
    otpLength: 6,
    otpTtlMinutes: 10,
    emailEnabled: false,
    emailProvider: 'none',
    emailFrom: null,
    smsEnabled: false,
    smsProvider: 'none',
    smsSenderId: null,
    notifyByEmail: true,
    notifyBySms: false,
    maxUploadBytes: 2_097_152,
    apiVersion: 'v1',
    rateLimitPerMinute: 0,
    maintenance: false,
    maintenanceMessage: 'Platform is under maintenance',
    locale: 'en',
    timeZone: 'Asia/Kolkata',
    brandName: 'FitMyFeat',
    primaryColor: '#111827',
  };
}

export function parseSettingsUpdate(body: object): Partial<PlatformSettingsValues> {
  const record = body as Record<string, unknown>;
  const values: Partial<PlatformSettingsValues> = {};
  assignString(values, 'platformName', record.platformName, isName);
  assignNullable(values, 'supportEmail', record.supportEmail, isEmail);
  assignNullable(values, 'webUrl', record.webUrl, isUrl);
  assignNullable(values, 'appUrl', record.appUrl, isUrl);
  assignChoice(values, 'environmentLabel', record.environmentLabel, ['staging', 'production']);
  assignBoolean(values, 'allowRegistration', record.allowRegistration);
  assignInteger(values, 'sessionMinutes', record.sessionMinutes, 5, 1_440);
  assignBoolean(values, 'otpEnabled', record.otpEnabled);
  assignInteger(values, 'otpLength', record.otpLength, 4, 8);
  assignInteger(values, 'otpTtlMinutes', record.otpTtlMinutes, 1, 60);
  assignBoolean(values, 'emailEnabled', record.emailEnabled);
  assignChoice(values, 'emailProvider', record.emailProvider, ['none', 'resend']);
  assignNullable(values, 'emailFrom', record.emailFrom, isEmail);
  assignBoolean(values, 'smsEnabled', record.smsEnabled);
  assignChoice(values, 'smsProvider', record.smsProvider, ['none', 'msg91']);
  assignNullable(values, 'smsSenderId', record.smsSenderId, isSender);
  assignBoolean(values, 'notifyByEmail', record.notifyByEmail);
  assignBoolean(values, 'notifyBySms', record.notifyBySms);
  assignInteger(values, 'maxUploadBytes', record.maxUploadBytes, 1_024, 20_000_000);
  assignString(values, 'apiVersion', record.apiVersion, (value) => API_VERSION.test(value));
  assignInteger(values, 'rateLimitPerMinute', record.rateLimitPerMinute, 0, 10_000);
  assignBoolean(values, 'maintenance', record.maintenance);
  assignString(values, 'maintenanceMessage', record.maintenanceMessage, isMessage);
  assignChoice(values, 'locale', record.locale, ['en', 'hi']);
  if (record.timeZone !== undefined) {
    if (typeof record.timeZone !== 'string' || !isTimeZone(record.timeZone)) {
      throw invalid();
    }
    values.timeZone = record.timeZone;
  }
  assignString(values, 'brandName', record.brandName, isName);
  if (record.primaryColor !== undefined) {
    if (typeof record.primaryColor !== 'string' || !COLOR.test(record.primaryColor)) {
      throw invalid();
    }
    values.primaryColor = record.primaryColor.toLowerCase();
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function isRateLimited(count: number, limit: number): boolean {
  return limit > 0 && count > limit;
}

function assignString<K extends keyof PlatformSettingsValues>(
  values: Partial<PlatformSettingsValues>,
  key: K,
  value: unknown,
  valid: (value: string) => boolean,
): void {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'string' || !valid(value)) {
    throw invalid();
  }
  values[key] = value as PlatformSettingsValues[K];
}

function assignNullable<K extends keyof PlatformSettingsValues>(
  values: Partial<PlatformSettingsValues>,
  key: K,
  value: unknown,
  valid: (value: string) => boolean,
): void {
  if (value === undefined) {
    return;
  }
  if (value === null) {
    values[key] = null as PlatformSettingsValues[K];
    return;
  }
  assignString(values, key, value, valid);
}

function assignBoolean(
  values: Partial<PlatformSettingsValues>,
  key: keyof PlatformSettingsValues,
  value: unknown,
): void {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'boolean') {
    throw invalid();
  }
  (values as Record<string, unknown>)[key] = value;
}

function assignInteger(
  values: Partial<PlatformSettingsValues>,
  key: keyof PlatformSettingsValues,
  value: unknown,
  min: number,
  max: number,
): void {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw invalid();
  }
  (values as Record<string, unknown>)[key] = value;
}

function assignChoice<K extends keyof PlatformSettingsValues>(
  values: Partial<PlatformSettingsValues>,
  key: K,
  value: unknown,
  choices: readonly string[],
): void {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'string' || !choices.includes(value)) {
    throw invalid();
  }
  values[key] = value as PlatformSettingsValues[K];
}

function isName(value: string): boolean {
  return NAME.test(value) && /[^\s]/.test(value);
}

function isMessage(value: string): boolean {
  return value.length >= 1 && value.length <= 200 && /[^\s]/.test(value);
}

function isEmail(value: string): boolean {
  return isValidEmailAddress(value);
}

function isUrl(value: string): boolean {
  return URL.test(value);
}

function isSender(value: string): boolean {
  return SENDER.test(value);
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function invalid(): BadRequestException {
  return new BadRequestException(SETTINGS_INVALID);
}
