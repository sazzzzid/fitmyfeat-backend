import { describe, expect, it } from 'vitest';
import { ONBOARDING_INVALID, onboardingProgress, parseComplete } from './onboarding-rules.js';

const ready = {
  registered: true,
  hasGym: true,
  hasOwner: true,
  planCode: 'pro',
  featuresConfigured: true,
  subdomain: 'gym-a',
  loggedIn: true,
  setupComplete: true,
  active: true,
};

describe('onboarding progress', () => {
  it('stops at the first incomplete stage', () => {
    const progress = onboardingProgress({ ...ready, planCode: null, featuresConfigured: false, active: true });
    expect(progress.stage).toBe('plan');
    expect(progress.complete).toBe(false);
  });

  it('is complete only when every stage is done', () => {
    expect(onboardingProgress(ready)).toMatchObject({ stage: 'active', complete: true });
    expect(parseComplete('false')).toBe(false);
    expect(() => parseComplete('maybe')).toThrow(ONBOARDING_INVALID);
  });
});
