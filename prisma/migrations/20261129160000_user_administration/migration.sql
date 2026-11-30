CREATE TYPE "login_result" AS ENUM (
  'success',
  'invalid_credentials',
  'disabled',
  'locked'
);

ALTER TABLE "user_accounts" ADD COLUMN "disabled_at" TIMESTAMPTZ(3);
ALTER TABLE "user_accounts" ADD COLUMN "locked_at" TIMESTAMPTZ(3);
ALTER TABLE "user_accounts" ADD COLUMN "verified_at" TIMESTAMPTZ(3);

CREATE TABLE "user_sessions" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_logins" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "result" "login_result" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_logins_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions"("user_id");
CREATE INDEX "user_logins_user_id_created_at_idx" ON "user_logins"("user_id", "created_at");

ALTER TABLE "user_sessions"
  ADD CONSTRAINT "user_sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "user_logins"
  ADD CONSTRAINT "user_logins_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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
);
