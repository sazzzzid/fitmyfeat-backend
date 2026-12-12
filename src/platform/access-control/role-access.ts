import type { Permission } from './permissions.js';
import { ROLE_NAMES } from './role-names.js';

export const ROLE_VALUES_INVALID = 'Role values are not valid';
export const ROLE_NOT_FOUND = 'Role was not found';
export const ROLE_NAME_USED = 'Role name is already used';
export const ROLE_CANNOT_CHANGE = 'Role cannot be changed';
export const ROLE_ASSIGNED = 'Role is assigned';
export const ROLE_HAS_DEPENDENTS = 'Role has dependent roles';
export const ROLE_RANK_INVALID = 'Role rank is not valid';
export const PRIVILEGED_REQUIRED = 'Privileged access is required';
export const GROUP_NOT_FOUND = 'Permission group was not found';
export const GROUP_VALUES_INVALID = 'Permission group is not valid';
export const ROLE_RANK_REQUIRED = 'Role is above your rank';
export const LAST_SUPER_ADMIN = 'At least one active Super_Admin is required';

export const PRIVILEGED_PERMISSIONS = [
  'manage_roles',
  'manage_platform_finance',
] as const;

export const BUILT_IN_ROLES = [
  ROLE_NAMES.superAdmin,
  ROLE_NAMES.gymOwner,
  ROLE_NAMES.gymStaff,
] as const;

export interface PlatformRoleSeed {
  name: string;
  description: string;
  rank: number;
  parent: string | null;
  platformAccess: boolean;
  supportAccess: boolean;
  privileged: boolean;
  permissions: readonly Permission[];
}

export const PLATFORM_ROLE_SEEDS: readonly PlatformRoleSeed[] = [
  {
    name: ROLE_NAMES.superAdmin,
    description: 'Complete SaaS administration',
    rank: 100,
    parent: null,
    platformAccess: true,
    supportAccess: false,
    privileged: true,
    permissions: [
      'view_dashboard',
      'manage_users',
      'manage_roles',
      'review_gyms',
      'manage_plans',
      'manage_subscriptions',
      'manage_platform_finance',
      'manage_message_templates',
      'manage_marketplace',
    ],
  },
  {
    name: 'Platform_Admin',
    description: 'Platform operations',
    rank: 80,
    parent: ROLE_NAMES.superAdmin,
    platformAccess: true,
    supportAccess: false,
    privileged: true,
    permissions: [
      'view_dashboard',
      'manage_users',
      'review_gyms',
      'manage_plans',
      'manage_subscriptions',
      'manage_platform_finance',
      'manage_message_templates',
    ],
  },
  {
    name: 'Technical_Admin',
    description: 'Technical operations',
    rank: 60,
    parent: 'Platform_Admin',
    platformAccess: true,
    supportAccess: false,
    privileged: false,
    permissions: ['view_dashboard', 'review_gyms', 'manage_message_templates'],
  },
  {
    name: 'Onboarding_Admin',
    description: 'Gym onboarding',
    rank: 50,
    parent: 'Platform_Admin',
    platformAccess: true,
    supportAccess: false,
    privileged: false,
    permissions: ['review_gyms', 'manage_users', 'view_plans'],
  },
  {
    name: 'Support_Admin',
    description: 'Customer support',
    rank: 40,
    parent: 'Platform_Admin',
    platformAccess: true,
    supportAccess: true,
    privileged: false,
    permissions: ['view_dashboard', 'review_gyms', 'manage_users'],
  },
  {
    name: 'Read_Only_Admin',
    description: 'View-only access',
    rank: 20,
    parent: 'Support_Admin',
    platformAccess: true,
    supportAccess: false,
    privileged: false,
    permissions: ['view_dashboard', 'view_plans'],
  },
  {
    name: ROLE_NAMES.gymOwner,
    description: 'Gym owner',
    rank: 10,
    parent: null,
    platformAccess: false,
    supportAccess: false,
    privileged: false,
    permissions: [],
  },
  {
    name: ROLE_NAMES.gymStaff,
    description: 'Gym staff',
    rank: 0,
    parent: null,
    platformAccess: false,
    supportAccess: false,
    privileged: false,
    permissions: [],
  },
];

export const PERMISSION_GROUP_SEEDS = [
  {
    code: 'platform_operations',
    name: 'Platform operations',
    permissions: [
      'view_dashboard',
      'review_gyms',
      'manage_plans',
      'manage_subscriptions',
      'manage_message_templates',
    ],
  },
  {
    code: 'customer_support',
    name: 'Customer support',
    permissions: ['view_dashboard', 'review_gyms', 'manage_users'],
  },
  {
    code: 'technical_operations',
    name: 'Technical operations',
    permissions: ['view_dashboard', 'review_gyms', 'manage_message_templates'],
  },
  {
    code: 'gym_onboarding',
    name: 'Gym onboarding',
    permissions: ['review_gyms', 'manage_users', 'view_plans'],
  },
  {
    code: 'read_only',
    name: 'Read only',
    permissions: ['view_dashboard', 'view_plans'],
  },
  {
    code: 'privileged_access',
    name: 'Privileged access',
    permissions: ['manage_roles', 'manage_platform_finance'],
  },
] as const;

export function isBuiltInRole(name: string): boolean {
  return (BUILT_IN_ROLES as readonly string[]).includes(name);
}

export function isPrivilegedPermission(name: string): boolean {
  return (PRIVILEGED_PERMISSIONS as readonly string[]).includes(name);
}

export function isRoleName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name.length >= 1 &&
    name.length <= 64 &&
    !name.startsWith(' ') &&
    !name.endsWith(' ') &&
    /[^ ]/.test(name)
  );
}

export interface RoleFacts {
  name: string;
  rank: number;
  privileged: boolean;
}

/**
 * Whether an account holding `actor` may give, take away, or act on an
 * account holding `target`. Rank decides, so custom roles work: the actor
 * must strictly outrank the target. Super_Admin is the only exception, and
 * only Super_Admin may act on Super_Admin or on a privileged role without
 * being privileged itself.
 */
export function canAdministerRole(
  actor: RoleFacts,
  target: RoleFacts,
): boolean {
  if (actor.name === ROLE_NAMES.superAdmin) {
    return true;
  }
  if (target.name === ROLE_NAMES.superAdmin) {
    return false;
  }
  if (target.privileged && !actor.privileged) {
    return false;
  }
  return actor.rank > target.rank;
}

export function hierarchyIsValid(
  rank: number,
  parentRank: number | null,
): boolean {
  return (
    Number.isInteger(rank) &&
    rank >= 0 &&
    rank <= 100 &&
    (parentRank === null || parentRank > rank)
  );
}
