import { describe, expect, it } from 'vitest';
import { resolveModuleGrant, type ModuleGrantInput } from './module-rules.js';

function grant(overrides: Partial<ModuleGrantInput> = {}): ModuleGrantInput {
  return {
    isActive: true,
    rollout: 'general',
    planEnabled: true,
    planUsageLimit: 100,
    exception: null,
    subscriptionInEffect: true,
    ...overrides,
  };
}

describe('resolveModuleGrant', () => {
  it('grants an active general module from the current plan', () => {
    expect(resolveModuleGrant(grant())).toEqual({
      granted: true,
      usageLimit: 100,
      source: 'plan',
    });
  });

  it('withholds a deactivated module and a plan the gym is not on', () => {
    expect(resolveModuleGrant(grant({ isActive: false })).granted).toBe(false);
    expect(
      resolveModuleGrant(grant({ subscriptionInEffect: false })).granted,
    ).toBe(false);
    expect(resolveModuleGrant(grant({ planEnabled: false })).granted).toBe(false);
  });

  it('lets a deny exception override the plan', () => {
    expect(
      resolveModuleGrant(
        grant({
          exception: { effect: 'deny', limitOverride: false, usageLimit: null },
        }),
      ),
    ).toEqual({ granted: false, usageLimit: null, source: 'exception' });
  });

  it('lets an allow exception grant a module the plan does not include', () => {
    expect(
      resolveModuleGrant(
        grant({
          planEnabled: false,
          exception: { effect: 'allow', limitOverride: true, usageLimit: 5 },
        }),
      ),
    ).toEqual({ granted: true, usageLimit: 5, source: 'exception' });
  });

  it('requires beta access while a module is in beta', () => {
    expect(resolveModuleGrant(grant({ rollout: 'beta' })).granted).toBe(false);
    expect(
      resolveModuleGrant(
        grant({
          rollout: 'beta',
          exception: { effect: 'beta', limitOverride: false, usageLimit: null },
        }),
      ),
    ).toEqual({ granted: true, usageLimit: 100, source: 'beta' });
  });
});
