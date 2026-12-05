import { BadRequestException } from '@nestjs/common';
import type { BillingInterval } from '@prisma/client';
import { addBillingInterval, addTrialDays } from '../subscriptions/billing-period.js';

export const ADDON_CODE = 'marketplace';
export const ADDON_VALUES_INVALID = 'Marketplace add-on values are not valid';
export const ADDON_EXISTS = 'Marketplace add-on already exists';
export const ADDON_NOT_FOUND = 'Marketplace add-on was not found';
export const ADDON_UNAVAILABLE = 'Marketplace add-on is not available';
export const ADDON_GYM_INACTIVE = 'Marketplace add-on requires an active gym';
export const ADDON_BASE_REQUIRED = 'Marketplace add-on requires an active base subscription';
export const ADDON_INCLUDED = 'Marketplace is already included in the current plan';
export const ADDON_DUPLICATE = 'A marketplace add-on is already active for this period';
export const ADDON_TRIAL_USED = 'A marketplace trial was already used';
export const ADDON_TRIAL_UNCONFIGURED = 'Marketplace trial is not configured';
export const ADDON_PAYMENT_NOT_PENDING = 'No marketplace payment is pending';
export const ADDON_CANNOT_RENEW = 'Marketplace add-on cannot be renewed';
export const ADDON_CANNOT_SUSPEND = 'Marketplace add-on cannot be suspended';
export const ADDON_CANNOT_REACTIVATE = 'Marketplace add-on period has ended';
export const ADDON_CANNOT_REVOKE = 'Marketplace add-on cannot be revoked';

const MAX_INT = 2_147_483_647;
const INTERVALS = ['monthly', 'quarterly', 'yearly'] as const;

export type AddonInterval = (typeof INTERVALS)[number];
export type AddonSource = 'purchased' | 'complimentary' | 'trial';
export type AddonStoredStatus = 'trialing' | 'pending_payment' | 'active' | 'suspended' | 'revoked';
export type AddonReportedStatus = AddonStoredStatus | 'expired';

export interface AddonPeriod {
  id: string;
  source: AddonSource;
  status: AddonStoredStatus;
  billingInterval: AddonInterval | null;
  pricePaise: number | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  createdAt: Date;
}

export interface AddonCatalogPrices {
  monthlyPricePaise: number;
  quarterlyPricePaise: number;
  yearlyPricePaise: number;
  trialDays: number;
  isActive: boolean;
}

/** A purchased, trial, or complimentary row whose period is still open. */
export function isAddonInEffect(row: Pick<AddonPeriod, 'status' | 'currentPeriodEnd'>, now: Date): boolean {
  return (
    (row.status === 'active' || row.status === 'trialing') &&
    row.currentPeriodEnd !== null &&
    row.currentPeriodEnd.getTime() > now.getTime()
  );
}

/** Pending, suspended-but-open, or in-effect rows block a second add-on. */
export function addonBlocksAnother(row: Pick<AddonPeriod, 'status' | 'currentPeriodEnd'>, now: Date): boolean {
  if (row.status === 'pending_payment') {
    return true;
  }
  if (
    row.status === 'suspended' &&
    row.currentPeriodEnd !== null &&
    row.currentPeriodEnd.getTime() > now.getTime()
  ) {
    return true;
  }
  return isAddonInEffect(row, now);
}

export function reportedAddonStatus(row: Pick<AddonPeriod, 'status' | 'currentPeriodEnd'>, now: Date): AddonReportedStatus {
  if (row.status === 'pending_payment' || row.status === 'suspended' || row.status === 'revoked') {
    return row.status;
  }
  return isAddonInEffect(row, now) ? row.status : 'expired';
}

export function priceForInterval(catalog: AddonCatalogPrices, interval: AddonInterval): number {
  if (interval === 'yearly') {
    return catalog.yearlyPricePaise;
  }
  if (interval === 'quarterly') {
    return catalog.quarterlyPricePaise;
  }
  return catalog.monthlyPricePaise;
}

export function periodEndFor(start: Date, interval: AddonInterval): Date {
  return addBillingInterval(start, interval);
}

export function trialEnd(start: Date, days: number): Date {
  return addTrialDays(start, days);
}

export function renewedPeriod(
  row: Pick<AddonPeriod, 'currentPeriodStart' | 'currentPeriodEnd'>,
  interval: AddonInterval,
  now: Date,
): { start: Date; end: Date } {
  const open = row.currentPeriodEnd !== null && row.currentPeriodEnd.getTime() > now.getTime();
  if (!open || row.currentPeriodEnd === null) {
    return { start: now, end: periodEndFor(now, interval) };
  }
  return {
    start: row.currentPeriodStart ?? now,
    end: periodEndFor(row.currentPeriodEnd, interval),
  };
}

export function parseAddonInterval(value: unknown): AddonInterval {
  if (typeof value !== 'string' || !INTERVALS.includes(value as AddonInterval)) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return value as AddonInterval;
}

export function parseCatalogCreate(body: object): AddonCatalogPrices {
  const record = asRecord(body);
  return {
    monthlyPricePaise: parsePaise(record.monthlyPricePaise),
    quarterlyPricePaise: parsePaise(record.quarterlyPricePaise),
    yearlyPricePaise: parsePaise(record.yearlyPricePaise),
    trialDays: record.trialDays === undefined ? 0 : parseTrialDays(record.trialDays),
    isActive: true,
  };
}

export function parseCatalogUpdate(body: object): Partial<AddonCatalogPrices> {
  const record = asRecord(body);
  const values: Partial<AddonCatalogPrices> = {};
  if (record.monthlyPricePaise !== undefined) {
    values.monthlyPricePaise = parsePaise(record.monthlyPricePaise);
  }
  if (record.quarterlyPricePaise !== undefined) {
    values.quarterlyPricePaise = parsePaise(record.quarterlyPricePaise);
  }
  if (record.yearlyPricePaise !== undefined) {
    values.yearlyPricePaise = parsePaise(record.yearlyPricePaise);
  }
  if (record.trialDays !== undefined) {
    values.trialDays = parseTrialDays(record.trialDays);
  }
  if (record.isActive !== undefined) {
    if (typeof record.isActive !== 'boolean') {
      throw new BadRequestException(ADDON_VALUES_INVALID);
    }
    values.isActive = record.isActive;
  }
  if (Object.keys(values).length === 0) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return values;
}

export function parseExpiresAt(value: unknown, now: Date): Date {
  if (typeof value !== 'string') {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now.getTime()) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return parsed;
}

export function asBillingInterval(interval: AddonInterval): BillingInterval {
  return interval;
}

function parsePaise(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_INT) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return value;
}

function parseTrialDays(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 365) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return value;
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(ADDON_VALUES_INVALID);
  }
  return body as Record<string, unknown>;
}
