ALTER TABLE "roles" ADD COLUMN "description" TEXT;
ALTER TABLE "roles" ADD COLUMN "rank" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "roles" ADD COLUMN "parent_role_id" UUID;
ALTER TABLE "roles" ADD COLUMN "platform_access" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "roles" ADD COLUMN "support_access" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "roles" ADD COLUMN "privileged" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "roles"
  ADD CONSTRAINT "roles_parent_role_id_fkey"
  FOREIGN KEY ("parent_role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "roles"
SET "rank" = 100, "platform_access" = true, "privileged" = true
WHERE "name" = 'Super_Admin';

UPDATE "roles" SET "rank" = 10 WHERE "name" = 'Gym_Owner';

CREATE TABLE "permission_groups" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "permission_groups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "permission_groups_code_key" ON "permission_groups"("code");

CREATE TABLE "permission_group_items" (
  "group_id" UUID NOT NULL,
  "permission_id" UUID NOT NULL,
  CONSTRAINT "permission_group_items_pkey" PRIMARY KEY ("group_id", "permission_id")
);

ALTER TABLE "permission_group_items"
  ADD CONSTRAINT "permission_group_items_group_id_fkey"
  FOREIGN KEY ("group_id") REFERENCES "permission_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "permission_group_items"
  ADD CONSTRAINT "permission_group_items_permission_id_fkey"
  FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
);
