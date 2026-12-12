import { describe, expect, it } from 'vitest';
import {
  canAdministerRole,
  hierarchyIsValid,
  isPrivilegedPermission,
  type RoleFacts,
} from './role-access.js';

const role = (name: string, rank: number, privileged = false): RoleFacts => ({
  name,
  rank,
  privileged,
});

const SUPER = role('Super_Admin', 100, true);
const PLATFORM = role('Platform_Admin', 80, true);
const ONBOARDING = role('Onboarding_Admin', 50);
const SUPPORT = role('Support_Admin', 40);
const READ_ONLY = role('Read_Only_Admin', 20);
const OWNER = role('Gym_Owner', 10);
const PRIVILEGED_LOW = role('Finance_Auditor', 30, true);
const CUSTOM_TOP = role('Custom_Top', 100);

describe('platform role access', () => {
  it('requires a parent to outrank the role', () => {
    expect(hierarchyIsValid(40, 80)).toBe(true);
    expect(hierarchyIsValid(80, 40)).toBe(false);
    expect(hierarchyIsValid(100, null)).toBe(true);
    expect(hierarchyIsValid(101, null)).toBe(false);
  });

  it('treats role administration and platform finance as privileged', () => {
    expect(isPrivilegedPermission('manage_roles')).toBe(true);
    expect(isPrivilegedPermission('manage_platform_finance')).toBe(true);
    expect(isPrivilegedPermission('manage_users')).toBe(false);
  });
});

describe('canAdministerRole', () => {
  it.each([
    // actor, target, allowed
    [SUPER, SUPER, true],
    [SUPER, PLATFORM, true],
    [SUPER, OWNER, true],
    [SUPER, PRIVILEGED_LOW, true],
    [PLATFORM, SUPER, false],
    [PLATFORM, PLATFORM, false],
    [PLATFORM, SUPPORT, true],
    [PLATFORM, OWNER, true],
    [PLATFORM, PRIVILEGED_LOW, true],
    [ONBOARDING, SUPER, false],
    [ONBOARDING, SUPPORT, true],
    [SUPPORT, SUPER, false],
    [SUPPORT, PLATFORM, false],
    [SUPPORT, ONBOARDING, false],
    [SUPPORT, SUPPORT, false],
    [SUPPORT, READ_ONLY, true],
    [SUPPORT, OWNER, true],
    [SUPPORT, PRIVILEGED_LOW, false],
    [READ_ONLY, OWNER, true],
    [OWNER, READ_ONLY, false],
    [CUSTOM_TOP, SUPER, false],
    [CUSTOM_TOP, PLATFORM, false],
    [CUSTOM_TOP, SUPPORT, true],
  ] as const)('%o administers %o: %s', (actor, target, allowed) => {
    expect(canAdministerRole(actor, target)).toBe(allowed);
  });

  it('uses rank, not the role name, for custom roles', () => {
    expect(
      canAdministerRole(role('Regional_Lead', 70), role('Area_Desk', 69)),
    ).toBe(true);
    expect(
      canAdministerRole(role('Area_Desk', 69), role('Regional_Lead', 70)),
    ).toBe(false);
  });
});
