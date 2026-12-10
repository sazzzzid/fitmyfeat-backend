CREATE TABLE "gym_feature_permissions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "permission" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gym_feature_permissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gym_feature_permissions_gym_id_permission_key" ON "gym_feature_permissions"("gym_id", "permission");

ALTER TABLE "gym_feature_permissions"
  ADD CONSTRAINT "gym_feature_permissions_permission_check" CHECK ("permission" IN (
    'create_gym',
    'manage_owner_profile',
    'manage_gym_setup',
    'view_plans',
    'manage_gym_subscription',
    'manage_members',
    'manage_staff',
    'manage_gym_finance',
    'manage_communications',
    'manage_gym_marketplace'
  ));

ALTER TABLE "gym_feature_permissions"
  ADD CONSTRAINT "gym_feature_permissions_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gym_feature_permissions"
  ADD CONSTRAINT "gym_feature_permissions_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gym_feature_permissions"
  ADD CONSTRAINT "gym_feature_permissions_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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
  COALESCE(role_permissions."enabled", false),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "gyms" AS gyms
CROSS JOIN (
  VALUES
    ('create_gym'),
    ('manage_owner_profile'),
    ('manage_gym_setup'),
    ('view_plans'),
    ('manage_gym_subscription'),
    ('manage_members'),
    ('manage_staff'),
    ('manage_gym_finance'),
    ('manage_communications'),
    ('manage_gym_marketplace')
) AS catalog(name)
LEFT JOIN "roles" AS owner_role ON owner_role."name" = 'Gym_Owner'
LEFT JOIN "permissions" AS permissions ON permissions."name" = catalog.name
LEFT JOIN "role_permissions" AS role_permissions
  ON role_permissions."role_id" = owner_role."id"
  AND role_permissions."permission_id" = permissions."id"
WHERE NOT EXISTS (
  SELECT 1
  FROM "gym_feature_permissions" AS existing
  WHERE existing."gym_id" = gyms."id"
    AND existing."permission" = catalog.name
);

ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_shape_check";

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_shape_check" CHECK (
  (
    "target_type" = 'role_template'
    AND "gym_id" IS NULL
    AND "action" = 'template_updated'
  )
  OR (
    "target_type" = 'staff'
    AND "gym_id" IS NOT NULL
    AND "action" IN (
      'staff_created', 'staff_updated', 'staff_disabled', 'staff_enabled'
    )
  )
  OR (
    "target_type" = 'organization'
    AND "gym_id" IS NOT NULL
    AND "gym_id" = "target_id"
    AND "action" IN (
      'organization_created',
      'organization_updated',
      'organization_owner_assigned',
      'organization_activated',
      'organization_deactivated',
      'organization_suspended',
      'organization_restored',
      'organization_archived',
      'organization_verified',
      'organization_unverified'
    )
  )
  OR (
    "target_type" = 'user'
    AND "gym_id" IS NULL
    AND "action" IN (
      'user_created',
      'user_updated',
      'user_activated',
      'user_deactivated',
      'user_locked',
      'user_unlocked',
      'user_reset_requested',
      'user_verified',
      'user_unverified',
      'user_role_assigned',
      'user_organization_assigned'
    )
  )
  OR (
    "target_type" = 'role'
    AND "gym_id" IS NULL
    AND "action" IN (
      'role_created',
      'role_updated',
      'role_permission_changed',
      'role_group_applied',
      'role_deleted'
    )
  )
  OR (
    "target_type" = 'permission_group'
    AND "gym_id" IS NULL
    AND "action" = 'permission_group_updated'
  )
  OR (
    "target_type" = 'subscription'
    AND "gym_id" IS NOT NULL
    AND "action" IN (
      'subscription_assigned',
      'subscription_changed',
      'subscription_suspended',
      'subscription_resumed'
    )
  )
  OR (
    "target_type" = 'support'
    AND "gym_id" IS NOT NULL
    AND "action" IN (
      'support_opened',
      'support_assigned',
      'support_note_added'
    )
  )
  OR (
    "target_type" = 'session'
    AND "gym_id" IS NULL
    AND "action" = 'session_revoked'
  )
  OR (
    "target_type" = 'gym_feature_permission'
    AND "gym_id" IS NOT NULL
    AND "action" = 'gym_feature_permission_changed'
  )
);
