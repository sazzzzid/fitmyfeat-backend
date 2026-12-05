-- AlterEnum
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'awaiting_payment';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'payment_under_review';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'payment_verified';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'ready_for_pickup';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'picked_up';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'payment_rejected';
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'reconciliation_required';

-- AlterTable
ALTER TABLE "marketplace_settings"
  ADD COLUMN "advance_percent" INTEGER NOT NULL DEFAULT 10;

ALTER TABLE "marketplace_settings"
  ADD CONSTRAINT "marketplace_settings_advance_percent_range"
  CHECK ("advance_percent" >= 0 AND "advance_percent" <= 100);

ALTER TABLE "marketplace_reservations"
  ADD COLUMN "reservation_number" TEXT,
  ADD COLUMN "member_id" UUID,
  ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "total_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "advance_percent" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "advance_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "remaining_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "payment_deadline" TIMESTAMPTZ(3),
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD COLUMN "idempotency_key" TEXT,
  ADD COLUMN "variant_name" TEXT,
  ADD COLUMN "variant_value" TEXT;

UPDATE "marketplace_reservations"
SET
  "reservation_number" = 'RSV-' || upper(substr(replace("id"::text, '-', ''), 1, 10)),
  "payment_deadline" = "hold_expires_at",
  "total_paise" = COALESCE("selling_price_paise", 0) * "quantity",
  "advance_paise" = ((COALESCE("selling_price_paise", 0) * "quantity" * "advance_percent") + 50) / 100;

UPDATE "marketplace_reservations"
SET "remaining_paise" = "total_paise" - "advance_paise";

ALTER TABLE "marketplace_reservations"
  ALTER COLUMN "reservation_number" SET NOT NULL;

CREATE UNIQUE INDEX "marketplace_reservations_reservation_number_key"
  ON "marketplace_reservations"("reservation_number");

CREATE UNIQUE INDEX "marketplace_reservations_gym_idempotency_key"
  ON "marketplace_reservations"("gym_id", "idempotency_key");

ALTER TABLE "marketplace_reservations"
  ADD CONSTRAINT "marketplace_reservations_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_reservations"
  ADD CONSTRAINT "marketplace_reservations_quantity_positive" CHECK ("quantity" >= 1);

ALTER TABLE "marketplace_reservations"
  ADD CONSTRAINT "marketplace_reservations_amounts_nonnegative"
  CHECK (
    "total_paise" >= 0
    AND "advance_paise" >= 0
    AND "remaining_paise" >= 0
    AND "advance_percent" >= 0
    AND "advance_percent" <= 100
  );
