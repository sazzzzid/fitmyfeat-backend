import { BadRequestException } from '@nestjs/common';

export const MEMBERSHIP_INVALID = 'Membership values are not valid';
export const NOT_UPGRADE = 'Membership change is not an upgrade';
export const NOT_DOWNGRADE = 'Membership change is not a downgrade';
export const CANCELLATION_OPEN = 'Cancellation is already requested';
export const CANCELLATION_NOT_FOUND = 'Cancellation was not found';
export const CANCELLATION_CLOSED = 'Cancellation is already decided';

export const PLAN_INTERVALS = {
  monthly: 30,
  quarterly: 90,
  yearly: 365,
} as const;

export type PlanInterval = keyof typeof PLAN_INTERVALS;

const BENEFIT = /^[\w .,&-]{1,40}$/;

export function parsePlanInterval(value: unknown): PlanInterval | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === 'string' && value in PLAN_INTERVALS) {
    return value as PlanInterval;
  }
  throw invalid();
}

export function durationForInterval(interval: PlanInterval): number {
  return PLAN_INTERVALS[interval];
}

export function parseBenefits(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 20) {
    throw invalid();
  }
  const benefits = value.map((item) => {
    if (typeof item !== 'string' || !BENEFIT.test(item) || !/\S/.test(item)) {
      throw invalid();
    }
    return item;
  });
  if (new Set(benefits).size !== benefits.length) {
    throw invalid();
  }
  return benefits;
}

export function parseRules(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.length < 1 || value.length > 2000 || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

export function parseExtensionDays(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 90) {
    throw new BadRequestException(MEMBERSHIP_INVALID);
  }
  return value;
}

export function parseCancellationReason(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 500 || !/\S/.test(value)) {
    throw new BadRequestException(MEMBERSHIP_INVALID);
  }
  return value;
}

function invalid(): BadRequestException {
  return new BadRequestException('Membership product values are not valid');
}
