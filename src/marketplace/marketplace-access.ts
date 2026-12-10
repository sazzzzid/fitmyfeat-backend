import type { ReportedSubscriptionStatus } from '../platform/subscriptions/subscription-lifecycle/public.js';
import {
  entitlementsFrom,
  reportedStatus,
  type SubscriptionWithPlanCode,
} from '../platform/subscriptions/subscription-lifecycle/public.js';
import { isAddonInEffect, type AddonPeriod } from './add-ons/marketplace-addon.js';

export const MARKETPLACE_ADDON_FLAG = 'marketplace';

const PLATFORM_DISABLED = 'Platform marketplace is disabled';
const GYM_PERMISSION_DISABLED = 'Gym marketplace permission is disabled';
const ADDON_INACTIVE = 'Marketplace add-on is not active';
const GYM_NOT_ACTIVE = 'Gym status is not active';
const OWNER_NOT_GRANTED = 'Gym owner product permission is not granted';
const MARKETPLACE_SUSPENDED = 'Marketplace is suspended';

export type MarketplaceSubscriptionStatus = ReportedSubscriptionStatus | 'none';
export type MarketplaceActivationStatus = 'enabled' | 'disabled' | 'suspended';

export interface MarketplaceFacts {
  platformEnabled: boolean;
  gymPermissionEnabled: boolean;
  addonActive: boolean;
  gymStatus: string;
  ownerPermissionGranted: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  subscriptionStatus: MarketplaceSubscriptionStatus;
}

export interface MarketplaceAccess {
  platformEnabled: boolean;
  gymPermissionEnabled: boolean;
  addonActive: boolean;
  gymActive: boolean;
  ownerPermissionGranted: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  subscriptionStatus: MarketplaceSubscriptionStatus;
  gymStatus: string;
  activityAllowed: boolean;
  productManagementAllowed: boolean;
  accessAllowed: boolean;
  activationStatus: MarketplaceActivationStatus;
  restrictions: string[];
}

/**
 * Platform switch, gym permission, and the subscription add-on are separate
 * inputs. None of them is inferred from the others.
 */
export function marketplaceAccess(facts: MarketplaceFacts): MarketplaceAccess {
  const gymActive = facts.gymStatus === 'active';
  const activityAllowed =
    facts.platformEnabled &&
    facts.gymPermissionEnabled &&
    facts.addonActive &&
    gymActive &&
    !facts.suspended;
  const productManagementAllowed =
    activityAllowed && facts.ownerPermissionGranted;
  const restrictions: string[] = [];
  if (!facts.platformEnabled) {
    restrictions.push(PLATFORM_DISABLED);
  }
  if (!facts.gymPermissionEnabled) {
    restrictions.push(GYM_PERMISSION_DISABLED);
  }
  if (!facts.addonActive) {
    restrictions.push(ADDON_INACTIVE);
  }
  if (!gymActive) {
    restrictions.push(GYM_NOT_ACTIVE);
  }
  if (!facts.ownerPermissionGranted) {
    restrictions.push(OWNER_NOT_GRANTED);
  }
  if (facts.suspended) {
    restrictions.push(MARKETPLACE_SUSPENDED);
  }
  return {
    platformEnabled: facts.platformEnabled,
    gymPermissionEnabled: facts.gymPermissionEnabled,
    addonActive: facts.addonActive,
    gymActive,
    ownerPermissionGranted: facts.ownerPermissionGranted,
    suspended: facts.suspended,
    suspensionReason: facts.suspended ? facts.suspensionReason : null,
    subscriptionStatus: facts.subscriptionStatus,
    gymStatus: facts.gymStatus,
    activityAllowed,
    productManagementAllowed,
    accessAllowed: productManagementAllowed,
    activationStatus: facts.suspended
      ? 'suspended'
      : facts.gymPermissionEnabled
        ? 'enabled'
        : 'disabled',
    restrictions,
  };
}

export function subscriptionFacts(
  rows: readonly SubscriptionWithPlanCode[],
  now: Date,
  addons: readonly Pick<AddonPeriod, 'source' | 'status' | 'currentPeriodEnd'>[] = [],
): {
  addonActive: boolean;
  subscriptionStatus: MarketplaceSubscriptionStatus;
  includedInPlan: boolean;
  purchasedSeparately: boolean;
} {
  const entitlements = entitlementsFrom(rows, now);
  const baseInEffect = entitlements.plan !== null;
  const includedInPlan =
    baseInEffect && entitlements.featureFlags.includes(MARKETPLACE_ADDON_FLAG);
  const purchasedSeparately = addons.some(
    (row) => row.source === 'purchased' && isAddonInEffect(row, now),
  );
  const separate = addons.some((row) => isAddonInEffect(row, now));
  if (!baseInEffect) {
    return {
      addonActive: false,
      subscriptionStatus: baseStatus(rows, now),
      includedInPlan: false,
      purchasedSeparately,
    };
  }
  return {
    addonActive: includedInPlan || separate,
    subscriptionStatus: entitlements.status ?? 'none',
    includedInPlan,
    purchasedSeparately,
  };
}

function baseStatus(
  rows: readonly SubscriptionWithPlanCode[],
  now: Date,
): MarketplaceSubscriptionStatus {
  if (rows.length === 0) {
    return 'none';
  }
  const latest = [...rows].sort((left, right) => {
    const byCreated = right.createdAt.getTime() - left.createdAt.getTime();
    if (byCreated !== 0) {
      return byCreated;
    }
    return left.id < right.id ? 1 : -1;
  })[0];
  return latest ? reportedStatus(latest, now) : 'none';
}
