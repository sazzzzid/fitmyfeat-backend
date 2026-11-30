import { BadRequestException } from '@nestjs/common';

export const MODULE_VALUES_INVALID = 'Module values are not valid';
export const MODULE_NOT_FOUND = 'Module was not found';
export const MODULE_EXCEPTION_NOT_FOUND = 'Module exception was not found';
export const PLAN_NOT_FOUND = 'Plan was not found';
export const ORGANIZATION_NOT_FOUND = 'Organization was not found';
export const ORGANIZATION_ARCHIVED = 'Organization is archived';

const MAX_INT = 2_147_483_647;

export const PLATFORM_MODULES = [
  { code: 'owner_dashboard', name: 'Owner Dashboard', sortOrder: 0 },
  { code: 'member_management', name: 'Member Management', sortOrder: 1 },
  { code: 'attendance', name: 'Attendance', sortOrder: 2 },
  { code: 'member_app', name: 'Member App', sortOrder: 3 },
  { code: 'gym_website', name: 'Gym Website', sortOrder: 4 },
  { code: 'trainer_portal', name: 'Trainer Portal', sortOrder: 5 },
  { code: 'crm', name: 'CRM', sortOrder: 6 },
  { code: 'whatsapp_automation', name: 'WhatsApp Automation', sortOrder: 7 },
  { code: 'advanced_analytics', name: 'Advanced Analytics', sortOrder: 8 },
  { code: 'multi_branch', name: 'Multi-branch', sortOrder: 9 },
] as const;

export const MODULE_ROLLOUTS = ['general', 'beta'] as const;
export const MODULE_EFFECTS = ['allow', 'deny', 'beta'] as const;

export type ModuleRolloutValue = (typeof MODULE_ROLLOUTS)[number];
export type ModuleEffect = (typeof MODULE_EFFECTS)[number];
export type ModuleGrantSource = 'none' | 'plan' | 'exception' | 'beta';

export interface ModuleExceptionInput {
  effect: ModuleEffect;
  limitOverride: boolean;
  usageLimit: number | null;
}

export interface ModuleGrantInput {
  isActive: boolean;
  rollout: ModuleRolloutValue;
  planEnabled: boolean;
  planUsageLimit: number | null;
  exception: ModuleExceptionInput | null;
  subscriptionInEffect: boolean;
}

export interface ModuleGrant {
  granted: boolean;
  usageLimit: number | null;
  source: ModuleGrantSource;
}

export interface ModuleUpdate {
  isActive?: boolean;
  rollout?: ModuleRolloutValue;
}

export interface PlanModuleUpdate {
  enabled: boolean;
  usageLimit: number | null;
}

export interface ExceptionUpdate {
  effect: ModuleEffect;
  limitOverride: boolean;
  usageLimit: number | null;
}

export function resolveModuleGrant(input: ModuleGrantInput): ModuleGrant {
  if (!input.isActive) {
    return { granted: false, usageLimit: null, source: 'none' };
  }
  if (input.exception?.effect === 'deny') {
    return { granted: false, usageLimit: null, source: 'exception' };
  }
  if (input.rollout === 'beta') {
    if (input.exception?.effect === 'beta' || input.exception?.effect === 'allow') {
      return {
        granted: true,
        usageLimit: limitFor(input.exception, input),
        source: input.exception.effect === 'beta' ? 'beta' : 'exception',
      };
    }
    return { granted: false, usageLimit: null, source: 'none' };
  }
  if (input.exception?.effect === 'allow') {
    return {
      granted: true,
      usageLimit: limitFor(input.exception, input),
      source: 'exception',
    };
  }
  if (input.subscriptionInEffect && input.planEnabled) {
    return {
      granted: true,
      usageLimit: input.planUsageLimit,
      source: 'plan',
    };
  }
  return { granted: false, usageLimit: null, source: 'none' };
}

export function parseModuleUpdate(body: object): ModuleUpdate {
  const record = body as Record<string, unknown>;
  const values: ModuleUpdate = {};
  if (record.isActive !== undefined) {
    if (typeof record.isActive !== 'boolean') {
      throw invalid();
    }
    values.isActive = record.isActive;
  }
  if (record.rollout !== undefined) {
    if (!isRollout(record.rollout)) {
      throw invalid();
    }
    values.rollout = record.rollout;
  }
  if (values.isActive === undefined && values.rollout === undefined) {
    throw invalid();
  }
  return values;
}

export function parsePlanModule(body: object): PlanModuleUpdate {
  const record = body as Record<string, unknown>;
  if (typeof record.enabled !== 'boolean') {
    throw invalid();
  }
  if (!record.enabled) {
    return { enabled: false, usageLimit: null };
  }
  if (record.usageLimit === undefined) {
    return { enabled: true, usageLimit: null };
  }
  if (!isUsageLimit(record.usageLimit)) {
    throw invalid();
  }
  return { enabled: true, usageLimit: record.usageLimit };
}

export function parseException(body: object): ExceptionUpdate {
  const record = body as Record<string, unknown>;
  if (!isEffect(record.effect)) {
    throw invalid();
  }
  if (record.usageLimit === undefined) {
    return { effect: record.effect, limitOverride: false, usageLimit: null };
  }
  if (!isUsageLimit(record.usageLimit)) {
    throw invalid();
  }
  return { effect: record.effect, limitOverride: true, usageLimit: record.usageLimit };
}

function limitFor(exception: ModuleExceptionInput, input: ModuleGrantInput): number | null {
  if (exception.limitOverride) {
    return exception.usageLimit;
  }
  return input.planEnabled ? input.planUsageLimit : null;
}

function isRollout(value: unknown): value is ModuleRolloutValue {
  return typeof value === 'string' && (MODULE_ROLLOUTS as readonly string[]).includes(value);
}

function isEffect(value: unknown): value is ModuleEffect {
  return typeof value === 'string' && (MODULE_EFFECTS as readonly string[]).includes(value);
}

function isUsageLimit(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_INT)
  );
}

function invalid(): BadRequestException {
  return new BadRequestException(MODULE_VALUES_INVALID);
}
