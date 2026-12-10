ALTER TABLE "gym_feature_permissions" DROP CONSTRAINT "gym_feature_permissions_permission_check";

DELETE FROM "gym_feature_permissions"
WHERE "permission" IN (
  'create_gym',
  'manage_owner_profile',
  'manage_gym_setup',
  'view_plans',
  'manage_gym_subscription'
);

INSERT INTO "gym_feature_permissions" (
  "id",
  "gym_id",
  "permission",
  "is_enabled",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid(),
  gyms."id",
  catalog.name,
  gyms."status" = 'active'
    AND catalog.name IN ('manage_members', 'manage_staff', 'membership_plans', 'manage_gym_finance'),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "gyms" AS gyms
CROSS JOIN (
  VALUES
    ('manage_members'),
    ('attendance'),
    ('membership_management'),
    ('leads'),
    ('manage_staff'),
    ('member_support'),
    ('manage_gym_finance'),
    ('membership_plans'),
    ('manage_gym_marketplace'),
    ('manage_communications'),
    ('marketing'),
    ('gym_website'),
    ('reports'),
    ('gym_settings'),
    ('audit_log')
) AS catalog(name)
WHERE NOT EXISTS (
  SELECT 1
  FROM "gym_feature_permissions" AS existing
  WHERE existing."gym_id" = gyms."id"
    AND existing."permission" = catalog.name
);

ALTER TABLE "gym_feature_permissions"
  ADD CONSTRAINT "gym_feature_permissions_permission_check" CHECK ("permission" IN (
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
    'audit_log'
  ));
