export const PERMISSIONS = [
  'view_dashboard',
  'manage_users',
  'manage_roles',
  'review_gyms',
  'create_gym',
  'manage_owner_profile',
  'manage_gym_setup',
  'view_plans',
  'manage_plans',
  'manage_subscriptions',
  'manage_gym_subscription',
  'manage_members',
  'manage_staff',
  'manage_platform_finance',
  'manage_gym_finance',
  'manage_message_templates',
  'manage_communications',
  'manage_marketplace',
  'manage_gym_marketplace',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const GYM_FEATURE_PERMISSIONS = [
  'manage_members',
  'attendance',
  'membership_management',
  'leads',
  'manage_staff',
  'member_support',
  'manage_gym_finance',
  'membership_plans',
  'manage_gym_marketplace',
  'manage_communications',
  'marketing',
  'gym_website',
  'reports',
  'gym_settings',
  'audit_log',
] as const satisfies readonly string[];

export type GymFeaturePermission = (typeof GYM_FEATURE_PERMISSIONS)[number];

export function isGymFeaturePermission(name: string): name is GymFeaturePermission {
  return (GYM_FEATURE_PERMISSIONS as readonly string[]).includes(name);
}
