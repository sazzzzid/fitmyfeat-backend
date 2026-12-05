ALTER TABLE "marketplace_changes"
  ADD COLUMN "entity_type" TEXT,
  ADD COLUMN "entity_id" TEXT,
  ADD COLUMN "old_value" JSONB,
  ADD COLUMN "new_value" JSONB;

CREATE TABLE "marketplace_notifications" (
  "id" UUID NOT NULL,
  "gym_id" UUID,
  "audience" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "read_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_notifications_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "marketplace_notifications"
  ADD CONSTRAINT "marketplace_notifications_audience" CHECK ("audience" IN ('owner', 'super_admin')),
  ADD CONSTRAINT "marketplace_notifications_kind" CHECK ("kind" IN (
    'product_request', 'reservation', 'payment_proof', 'payment_verified', 'payment_rejected',
    'pickup_pending', 'cancellation_requested', 'refund_pending', 'complaint', 'stock_low', 'subscription_expiring'
  ));

CREATE INDEX "marketplace_notifications_audience_created_at_idx" ON "marketplace_notifications"("audience", "created_at");
CREATE INDEX "marketplace_notifications_gym_id_created_at_idx" ON "marketplace_notifications"("gym_id", "created_at");

ALTER TABLE "marketplace_notifications"
  ADD CONSTRAINT "marketplace_notifications_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
