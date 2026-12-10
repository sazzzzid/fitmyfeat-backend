import { BadRequestException } from '@nestjs/common';
import { parseGender, parseTags, type MemberGenderName } from './records/member-record-rules.js';
import {
  durationForInterval,
  parseBenefits,
  parsePlanInterval,
  parseRules,
  type PlanInterval,
} from '../memberships/membership-rules.js';

export const MEMBER_VALUES_INVALID = 'Member values are not valid';
export const PRODUCT_VALUES_INVALID = 'Membership product values are not valid';

const MAX_INT = 2_147_483_647;
const PAISE_PER_RUPEE = 100;
const NOT_ONLY_WHITESPACE = /[^ \t\r\n]/;

export const PAYMENT_INVALID = 'Payment is not valid';
export const MEMBER_FILTER_INVALID = 'Member filter is not valid';

export const PAYMENT_METHODS = ['cash', 'upi', 'card'] as const;
export type PaymentMethodName = (typeof PAYMENT_METHODS)[number];

export const MEMBER_FILTERS = [
  'active',
  'expiring',
  'expired',
  'frozen',
  'none',
  'left',
] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];

export interface PaymentInput {
  amountReceivedPaise: number;
  paidOn: Date;
  method: PaymentMethodName;
}

export interface MemberValues {
  fullName: string;
  contact: string;
  gender: MemberGenderName;
  notes: string | null;
  tags?: string[];
}

export interface CreateMemberInput extends MemberValues {
  allowDuplicateContact: boolean;
}

export interface ProductValues {
  name: string;
  pricePaise: number;
  durationDays: number;
  isActive: boolean;
  planInterval?: PlanInterval | null;
  benefits?: string[];
  rules?: string | null;
}

export function parseCreateMember(body: object): CreateMemberInput {
  const record = body as Record<string, unknown>;
  if (!isName(record.fullName, 100) || !isName(record.contact, 254)) {
    throw invalidMember();
  }
  if (
    record.allowDuplicateContact !== undefined &&
    record.allowDuplicateContact !== true &&
    record.allowDuplicateContact !== false &&
    record.allowDuplicateContact !== 'true' &&
    record.allowDuplicateContact !== 'false'
  ) {
    throw invalidMember();
  }
  const tags = record.tags === undefined ? undefined : parseTags(jsonValue(record.tags));
  return {
    fullName: record.fullName,
    contact: record.contact,
    gender: parseGender(record.gender),
    notes: parseNotes(record.notes, true),
    allowDuplicateContact: record.allowDuplicateContact === true || record.allowDuplicateContact === 'true',
    ...(tags === undefined ? {} : { tags }),
  };
}

export function parseUpdateMember(body: object, allowEmpty = false): Partial<MemberValues> {
  const record = body as Record<string, unknown>;
  const values: Partial<MemberValues> = {};
  if (record.fullName !== undefined) {
    if (!isName(record.fullName, 100)) {
      throw invalidMember();
    }
    values.fullName = record.fullName;
  }
  if (record.contact !== undefined) {
    if (!isName(record.contact, 254)) {
      throw invalidMember();
    }
    values.contact = record.contact;
  }
  if (record.gender !== undefined) {
    values.gender = parseGender(record.gender);
  }
  if (record.notes !== undefined) {
    values.notes = parseNotes(record.notes, false);
  }
  if (record.tags !== undefined) {
    values.tags = parseTags(jsonValue(record.tags));
  }
  if (!allowEmpty && Object.keys(values).length === 0) {
    throw invalidMember();
  }
  return values;
}

export function parseCreateProduct(body: object): ProductValues {
  const record = body as Record<string, unknown>;
  const planInterval = parsePlanInterval(record.planInterval);
  const durationDays = durationFrom(record.durationDays, planInterval);
  const pricePaise = rupeesToPaise(record.price);
  if (!isName(record.name, 64) || pricePaise === undefined || durationDays === undefined) {
    throw invalidProduct();
  }
  if (record.isActive !== undefined && typeof record.isActive !== 'boolean') {
    throw invalidProduct();
  }
  const benefits = record.benefits === undefined ? undefined : parseBenefits(record.benefits);
  const rules = record.rules === undefined ? undefined : parseRules(record.rules);
  return {
    name: record.name,
    pricePaise,
    durationDays,
    isActive: record.isActive ?? true,
    ...(planInterval === undefined ? {} : { planInterval }),
    ...(benefits === undefined ? {} : { benefits }),
    ...(rules === undefined ? {} : { rules }),
  };
}

export function parseUpdateProduct(body: object): Partial<ProductValues> {
  const record = body as Record<string, unknown>;
  const values: Partial<ProductValues> = {};
  if (record.name !== undefined) {
    if (!isName(record.name, 64)) {
      throw invalidProduct();
    }
    values.name = record.name;
  }
  if (record.price !== undefined) {
    const pricePaise = rupeesToPaise(record.price);
    if (pricePaise === undefined) {
      throw invalidProduct();
    }
    values.pricePaise = pricePaise;
  }
  if (record.durationDays !== undefined || record.planInterval !== undefined) {
    const planInterval = parsePlanInterval(record.planInterval);
    const durationDays = durationFrom(record.durationDays, planInterval);
    if (durationDays === undefined && planInterval === undefined) {
      throw invalidProduct();
    }
    if (planInterval !== undefined) {
      values.planInterval = planInterval;
    }
    if (durationDays !== undefined) {
      values.durationDays = durationDays;
    }
  }
  if (record.isActive !== undefined) {
    if (typeof record.isActive !== 'boolean') {
      throw invalidProduct();
    }
    values.isActive = record.isActive;
  }
  if (record.benefits !== undefined) {
    values.benefits = parseBenefits(record.benefits);
  }
  if (record.rules !== undefined) {
    values.rules = parseRules(record.rules);
  }
  if (Object.keys(values).length === 0) {
    throw invalidProduct();
  }
  return values;
}

function parseNotes(value: unknown, allowMissing: boolean): string | null {
  if (value === undefined || value === null) {
    if (allowMissing || value === null) {
      return null;
    }
  }
  if (typeof value === 'string' && value.length <= 1000) {
    return value;
  }
  throw invalidMember();
}

function durationFrom(
  value: unknown,
  interval: PlanInterval | null | undefined,
): number | undefined {
  if (interval) {
    const days = durationForInterval(interval);
    if (value !== undefined && value !== days) {
      throw invalidProduct();
    }
    return days;
  }
  if (value === undefined) {
    return undefined;
  }
  if (!isDuration(value)) {
    throw invalidProduct();
  }
  return value;
}

function jsonValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw invalidMember();
  }
}

function isName(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= max &&
    NOT_ONLY_WHITESPACE.test(value)
  );
}

export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

function rupeesToPaise(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  const paise = Math.round(value * PAISE_PER_RUPEE);
  if (Math.abs(value * PAISE_PER_RUPEE - paise) > 0.000_001 || paise > MAX_INT) {
    return undefined;
  }
  return paise;
}

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650;
}

function invalidMember(): BadRequestException {
  return new BadRequestException(MEMBER_VALUES_INVALID);
}

function invalidProduct(): BadRequestException {
  return new BadRequestException(PRODUCT_VALUES_INVALID);
}

const PAID_ON = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parsePayment(body: object): PaymentInput {
  const record = body as Record<string, unknown>;
  const amountReceivedPaise = rupeesToPaise(record.amountReceived);
  if (amountReceivedPaise === undefined || !isMethod(record.method)) {
    throw invalidPayment();
  }
  const paidOn = parsePaidOn(record.paidOn);
  if (!paidOn) {
    throw invalidPayment();
  }
  return {
    amountReceivedPaise,
    paidOn,
    method: record.method,
  };
}

export function parseMemberFilter(status: unknown): MemberFilter | undefined {
  if (status === undefined) {
    return undefined;
  }
  if (
    typeof status === 'string' &&
    (MEMBER_FILTERS as readonly string[]).includes(status)
  ) {
    return status as MemberFilter;
  }
  throw new BadRequestException(MEMBER_FILTER_INVALID);
}

function parsePaidOn(value: unknown): Date | null {
  if (typeof value !== 'string' || !PAID_ON.test(value)) {
    return null;
  }
  const [year, month, day] = value.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function isMethod(value: unknown): value is PaymentMethodName {
  return (
    typeof value === 'string' &&
    (PAYMENT_METHODS as readonly string[]).includes(value)
  );
}

function invalidPayment(): BadRequestException {
  return new BadRequestException(PAYMENT_INVALID);
}
