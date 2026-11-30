import { BadRequestException } from '@nestjs/common';

export const ONBOARDING_INVALID = 'Onboarding values are not valid';
export const ONBOARDING_STAGES = [
  'registration',
  'organization',
  'owner',
  'plan',
  'features',
  'subdomain',
  'login',
  'setup',
  'active',
] as const;

export type OnboardingStage = (typeof ONBOARDING_STAGES)[number];

const ASSIGNED_STATUSES = new Set(['trialing', 'active', 'pending_payment', 'suspended']);

export interface OnboardingFacts {
  registered: boolean;
  hasGym: boolean;
  hasOwner: boolean;
  planCode: string | null;
  featuresConfigured: boolean;
  subdomain: string | null;
  loggedIn: boolean;
  setupComplete: boolean;
  active: boolean;
}

export function parseComplete(value: unknown): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === 'true' || value === true) {
    return true;
  }
  if (value === 'false' || value === false) {
    return false;
  }
  throw new BadRequestException(ONBOARDING_INVALID);
}

export function assignedPlan(
  rows: Array<{ status: string; currentPeriodEnd: Date | null; createdAt: Date; plan: { code: string; planModules: unknown[] } }>,
  now: Date,
): { code: string; moduleCount: number } | null {
  const assigned = rows.filter((row) => ASSIGNED_STATUSES.has(row.status));
  const current = assigned.find((row) => inEffect(row, now)) ?? assigned[0];
  if (!current) {
    return null;
  }
  return { code: current.plan.code, moduleCount: current.plan.planModules.length };
}

function inEffect(row: { status: string; currentPeriodEnd: Date | null }, now: Date): boolean {
  return (
    (row.status === 'trialing' || row.status === 'active') &&
    row.currentPeriodEnd !== null &&
    row.currentPeriodEnd.getTime() > now.getTime()
  );
}

export function onboardingProgress(facts: OnboardingFacts): {
  stage: OnboardingStage;
  complete: boolean;
  steps: Array<{ code: OnboardingStage; done: boolean }>;
} {
  const done: Record<OnboardingStage, boolean> = {
    registration: facts.registered,
    organization: facts.hasGym,
    owner: facts.hasOwner,
    plan: facts.planCode !== null,
    features: facts.featuresConfigured,
    subdomain: facts.subdomain !== null,
    login: facts.loggedIn,
    setup: facts.setupComplete,
    active: facts.active,
  };
  const steps = ONBOARDING_STAGES.map((code) => ({ code, done: done[code] }));
  const stage = steps.find((step) => !step.done)?.code ?? 'active';
  return { stage, complete: steps.every((step) => step.done), steps };
}
