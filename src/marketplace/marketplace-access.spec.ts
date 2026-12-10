import { describe, expect, it } from 'vitest';
import {
  marketplaceAccess,
  subscriptionFacts,
  type MarketplaceFacts,
} from './marketplace-access.js';
import type { SubscriptionWithPlanCode } from '../platform/subscriptions/subscription-lifecycle/public.js';

const open: MarketplaceFacts = {
  platformEnabled: true,
  gymPermissionEnabled: true,
  addonActive: true,
  gymStatus: 'active',
  ownerPermissionGranted: true,
  suspended: false,
  suspensionReason: null,
  subscriptionStatus: 'active',
};

describe('marketplace access', () => {
  it('allows access only when every condition is true', () => {
    const access = marketplaceAccess(open);
    expect(access.accessAllowed).toBe(true);
    expect(access.activityAllowed).toBe(true);
    expect(access.productManagementAllowed).toBe(true);
    expect(access.restrictions).toEqual([]);
    expect(access.activationStatus).toBe('enabled');
  });

  it.each([
    ['platformEnabled', 'Platform marketplace is disabled'],
    ['gymPermissionEnabled', 'Gym marketplace permission is disabled'],
    ['addonActive', 'Marketplace add-on is not active'],
    ['ownerPermissionGranted', 'Gym owner product permission is not granted'],
  ] as const)('blocks access when %s is false', (field, restriction) => {
    const access = marketplaceAccess({ ...open, [field]: false });
    expect(access.accessAllowed).toBe(false);
    expect(access.restrictions).toContain(restriction);
  });

  it('keeps reservation activity when only the owner product grant is missing', () => {
    const access = marketplaceAccess({ ...open, ownerPermissionGranted: false });
    expect(access.activityAllowed).toBe(true);
    expect(access.productManagementAllowed).toBe(false);
    expect(access.accessAllowed).toBe(false);
  });

  it('blocks new activity when the gym is not active', () => {
    const access = marketplaceAccess({ ...open, gymStatus: 'suspended' });
    expect(access.gymActive).toBe(false);
    expect(access.activityAllowed).toBe(false);
    expect(access.restrictions).toContain('Gym status is not active');
  });

  it('blocks new activity while the marketplace is suspended and keeps the reason', () => {
    const access = marketplaceAccess({
      ...open,
      suspended: true,
      suspensionReason: 'Unpaid invoices',
    });
    expect(access.activityAllowed).toBe(false);
    expect(access.accessAllowed).toBe(false);
    expect(access.activationStatus).toBe('suspended');
    expect(access.suspensionReason).toBe('Unpaid invoices');
  });

  it('does not report a suspension reason after the marketplace is restored', () => {
    const access = marketplaceAccess({
      ...open,
      suspended: false,
      suspensionReason: 'old reason',
    });
    expect(access.suspensionReason).toBeNull();
    expect(access.activationStatus).toBe('enabled');
  });

  it('reads the add-on from the in-effect snapshot, not from an expired row', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    const expired = subscriptionFacts(
      [
        subscription({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          featureFlags: ['marketplace'],
          currentPeriodEnd: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ],
      now,
    );
    expect(expired).toEqual({
      addonActive: false,
      subscriptionStatus: 'expired',
      includedInPlan: false,
      purchasedSeparately: false,
    });

    const current = subscriptionFacts(
      [
        subscription({
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          featureFlags: ['attendance'],
          currentPeriodEnd: new Date('2026-12-01T00:00:00.000Z'),
        }),
      ],
      now,
    );
    expect(current).toEqual({
      addonActive: false,
      subscriptionStatus: 'active',
      includedInPlan: false,
      purchasedSeparately: false,
    });

    const entitled = subscriptionFacts(
      [
        subscription({
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          featureFlags: ['marketplace'],
          currentPeriodEnd: new Date('2026-12-01T00:00:00.000Z'),
        }),
      ],
      now,
    );
    expect(entitled).toEqual({
      addonActive: true,
      subscriptionStatus: 'active',
      includedInPlan: true,
      purchasedSeparately: false,
    });
  });

  it('keeps a separate add-on off when the base subscription is not in effect', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    const facts = subscriptionFacts(
      [
        subscription({
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          featureFlags: [],
          currentPeriodEnd: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ],
      now,
      [
        {
          source: 'purchased',
          status: 'active',
          currentPeriodEnd: new Date('2026-12-01T00:00:00.000Z'),
        },
      ],
    );
    expect(facts.addonActive).toBe(false);
    expect(facts.purchasedSeparately).toBe(true);
    expect(facts.subscriptionStatus).toBe('expired');
  });

  it('turns marketplace on for complimentary access while the base plan is active', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    const facts = subscriptionFacts(
      [
        subscription({
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          featureFlags: [],
          currentPeriodEnd: new Date('2026-12-01T00:00:00.000Z'),
        }),
      ],
      now,
      [
        {
          source: 'complimentary',
          status: 'active',
          currentPeriodEnd: new Date('2026-07-01T00:00:00.000Z'),
        },
      ],
    );
    expect(facts).toMatchObject({
      addonActive: true,
      includedInPlan: false,
      purchasedSeparately: false,
    });
  });
});

function subscription(values: {
  id: string;
  featureFlags: string[];
  currentPeriodEnd: Date;
}) {
  return {
    id: values.id,
    status: 'active' as const,
    currentPeriodEnd: values.currentPeriodEnd,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    featureFlags: values.featureFlags,
    planName: 'Pro',
    maxMembers: null,
    maxStaff: null,
    maxBranches: null,
    plan: { code: 'pro' },
  } as SubscriptionWithPlanCode;
}
