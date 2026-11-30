import { BadRequestException } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import {
  PLAN_CURRENCY,
  type PlanCurrency,
} from '../../common/constants/plan-currency.js';

export const PLAN_VALUES_INVALID = 'Plan values are not valid';

const MAX_INT = 2_147_483_647;
const MAX_TRIAL_DAYS = 365;
const MAX_FEATURE_FLAGS = 50;
const PLAN_CODE = /^[a-z][a-z0-9_]{0,31}$/;
const FEATURE_FLAG = /^[a-z][a-z0-9_]{0,63}$/;
const NOT_ONLY_WHITESPACE = /[^ \t\r\n]/;

export const BILLING_INTERVALS = ['monthly', 'quarterly', 'yearly'] as const;
export type BillingIntervalValue = (typeof BILLING_INTERVALS)[number];

export const PLAN_FEATURE_FLAGS = {
  customDomain: 'custom_domain',
  memberApp: 'member_app',
  crm: 'crm',
  analytics: 'analytics',
} as const;

export interface PlanFeatures {
  customDomain: boolean;
  memberApp: boolean;
  crm: boolean;
  analytics: boolean;
}

export interface PlanValues {
  name: string;
  priceMonthlyPaise: number;
  trialDays: number;
  featureFlags: string[];
  maxMembers: number | null;
  maxStaff: number | null;
  maxBranches: number | null;
  maxStorageBytes?: number | null;
  billingInterval?: BillingIntervalValue;
  isActive: boolean;
}

export interface NewPlanValues extends PlanValues {
  code: string;
}

export interface PlanUpdate extends Partial<PlanValues> {
  featureSelection?: Partial<PlanFeatures>;
}

export interface PlanResponse {
  code: string;
  name: string;
  priceMonthlyPaise: number;
  currency: PlanCurrency;
  trialDays: number;
  featureFlags: string[];
  features: PlanFeatures;
  maxMembers: number | null;
  maxStaff: number | null;
  maxBranches: number | null;
  maxStorageBytes: number | null;
  billingInterval: BillingIntervalValue;
  isActive: boolean;
}

const PLAN_FIELDS = [
  'name',
  'priceMonthlyPaise',
  'trialDays',
  'featureFlags',
  'maxMembers',
  'maxStaff',
  'maxBranches',
  'isActive',
] as const satisfies ReadonlyArray<keyof PlanValues>;

const FIELD_RULES: Record<(typeof PLAN_FIELDS)[number], (value: unknown) => boolean> = {
  name: isPlanName,
  priceMonthlyPaise: (value) => isIntegerInRange(value, 0, MAX_INT),
  trialDays: (value) => isIntegerInRange(value, 0, MAX_TRIAL_DAYS),
  featureFlags: isFeatureFlagList,
  maxMembers: isPlanLimit,
  maxStaff: isPlanLimit,
  maxBranches: isPlanLimit,
  isActive: (value) => typeof value === 'boolean',
};

/**
 * Validates a Plan creation body. `undefined` means the field was not
 * submitted. Every field except `isActive` is required; `null` is a value
 * only for the three limits, where it means unlimited.
 */
export function parseCreatePlan(body: object): NewPlanValues {
  const record = body as Record<string, unknown>;
  if (!isPlanCode(record.code)) {
    throw invalidPlanValues();
  }
  const values = { isActive: true } as PlanValues;
  for (const field of PLAN_FIELDS) {
    const value = record[field];
    if (value === undefined) {
      if (field === 'isActive') {
        continue;
      }
      throw invalidPlanValues();
    }
    assign(values, field, value);
  }
  const optional = readOptionalPlanFields(record);
  if (optional.featureSelection) {
    values.featureFlags = mergeFeatures(
      values.featureFlags,
      optional.featureSelection,
    );
  }
  return {
    code: record.code,
    ...values,
    ...(optional.billingInterval !== undefined
      ? { billingInterval: optional.billingInterval }
      : {}),
    ...(optional.maxStorageBytes !== undefined
      ? { maxStorageBytes: optional.maxStorageBytes }
      : {}),
  };
}

/**
 * Validates a Plan update body and returns only the submitted fields. At
 * least one field must be present, and the Plan_Code cannot change.
 */
export function parseUpdatePlan(body: object): PlanUpdate {
  const record = body as Record<string, unknown>;
  if (record.code !== undefined) {
    throw invalidPlanValues();
  }
  const values: PlanUpdate = {};
  let present = false;
  for (const field of PLAN_FIELDS) {
    const value = record[field];
    if (value === undefined) {
      continue;
    }
    present = true;
    assign(values, field, value);
  }
  const optional = readOptionalPlanFields(record);
  if (optional.billingInterval !== undefined) {
    present = true;
    values.billingInterval = optional.billingInterval;
  }
  if (optional.maxStorageBytes !== undefined) {
    present = true;
    values.maxStorageBytes = optional.maxStorageBytes;
  }
  if (optional.featureSelection !== undefined) {
    present = true;
    values.featureSelection = optional.featureSelection;
  }
  if (!present) {
    throw invalidPlanValues();
  }
  return values;
}

export function isPlanCode(value: unknown): value is string {
  return typeof value === 'string' && PLAN_CODE.test(value);
}

export function toPlanResponse(plan: Plan): PlanResponse {
  return {
    code: plan.code,
    name: plan.name,
    priceMonthlyPaise: plan.priceMonthlyPaise,
    currency: PLAN_CURRENCY,
    trialDays: plan.trialDays,
    featureFlags: [...plan.featureFlags],
    features: featuresFrom(plan.featureFlags),
    maxMembers: plan.maxMembers,
    maxStaff: plan.maxStaff,
    maxBranches: plan.maxBranches,
    maxStorageBytes: plan.maxStorageBytes ?? null,
    billingInterval: plan.billingInterval ?? 'monthly',
    isActive: plan.isActive,
  };
}

export function featuresFrom(flags: readonly string[]): PlanFeatures {
  const selected = new Set(flags);
  return {
    customDomain: selected.has(PLAN_FEATURE_FLAGS.customDomain),
    memberApp: selected.has(PLAN_FEATURE_FLAGS.memberApp),
    crm: selected.has(PLAN_FEATURE_FLAGS.crm),
    analytics: selected.has(PLAN_FEATURE_FLAGS.analytics),
  };
}

export function mergeFeatures(
  flags: readonly string[],
  selection: Partial<PlanFeatures>,
): string[] {
  const selected = new Set(flags);
  for (const key of Object.keys(PLAN_FEATURE_FLAGS) as Array<keyof PlanFeatures>) {
    const enabled = selection[key];
    const flag = PLAN_FEATURE_FLAGS[key];
    if (enabled === true) {
      selected.add(flag);
    } else if (enabled === false) {
      selected.delete(flag);
    }
  }
  return [...selected];
}

function assign(
  values: Partial<PlanValues>,
  field: (typeof PLAN_FIELDS)[number],
  value: unknown,
): void {
  if (!FIELD_RULES[field](value)) {
    throw invalidPlanValues();
  }
  (values as Record<string, unknown>)[field] = Array.isArray(value)
    ? [...(value as string[])]
    : value;
}

function isPlanName(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 64 &&
    NOT_ONLY_WHITESPACE.test(value)
  );
}

function isIntegerInRange(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isPlanLimit(value: unknown): value is number | null {
  return value === null || isIntegerInRange(value, 0, MAX_INT);
}

function isFeatureFlagList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > MAX_FEATURE_FLAGS) {
    return false;
  }
  const seen = new Set<string>();
  for (const flag of value) {
    if (typeof flag !== 'string' || !FEATURE_FLAG.test(flag) || seen.has(flag)) {
      return false;
    }
    seen.add(flag);
  }
  return true;
}

function readOptionalPlanFields(record: Record<string, unknown>): {
  billingInterval?: BillingIntervalValue;
  maxStorageBytes?: number | null;
  featureSelection?: Partial<PlanFeatures>;
} {
  const values: {
    billingInterval?: BillingIntervalValue;
    maxStorageBytes?: number | null;
    featureSelection?: Partial<PlanFeatures>;
  } = {};
  if (record.billingInterval !== undefined) {
    if (!isBillingInterval(record.billingInterval)) {
      throw invalidPlanValues();
    }
    values.billingInterval = record.billingInterval;
  }
  if (record.maxStorageBytes !== undefined) {
    if (!isPlanLimit(record.maxStorageBytes)) {
      throw invalidPlanValues();
    }
    values.maxStorageBytes = record.maxStorageBytes;
  }
  if (record.features !== undefined) {
    const selection = parseFeatureSelection(record.features);
    if (Object.keys(selection).length > 0) {
      values.featureSelection = selection;
    }
  }
  return values;
}

function isBillingInterval(value: unknown): value is BillingIntervalValue {
  return (
    typeof value === 'string' &&
    (BILLING_INTERVALS as readonly string[]).includes(value)
  );
}

function parseFeatureSelection(value: unknown): Partial<PlanFeatures> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidPlanValues();
  }
  const selection: Partial<PlanFeatures> = {};
  for (const [key, enabled] of Object.entries(value)) {
    if (!(key in PLAN_FEATURE_FLAGS) || typeof enabled !== 'boolean') {
      throw invalidPlanValues();
    }
    selection[key as keyof PlanFeatures] = enabled;
  }
  return selection;
}

function invalidPlanValues(): BadRequestException {
  return new BadRequestException(PLAN_VALUES_INVALID);
}
