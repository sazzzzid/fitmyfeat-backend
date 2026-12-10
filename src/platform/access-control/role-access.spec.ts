import { describe, expect, it } from 'vitest';
import { hierarchyIsValid, isPrivilegedPermission } from './role-access.js';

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