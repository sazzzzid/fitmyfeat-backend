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
);
