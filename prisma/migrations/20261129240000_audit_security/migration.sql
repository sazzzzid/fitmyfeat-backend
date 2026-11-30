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
);

CREATE TABLE "platform_data_access" (
  "id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "resource_type" TEXT NOT NULL,
  "resource_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_data_access_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "platform_data_access_created_at_idx" ON "platform_data_access"("created_at");

ALTER TABLE "platform_data_access" ADD CONSTRAINT "platform_data_access_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform_data_access" ADD CONSTRAINT "platform_data_access_shape_check" CHECK (
  "resource_type" IN ('organization', 'user')
);
