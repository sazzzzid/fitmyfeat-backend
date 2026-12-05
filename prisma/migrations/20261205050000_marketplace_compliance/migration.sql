ALTER TABLE "marketplace_seller_profiles"
  ADD COLUMN "fssai_license" TEXT;

ALTER TABLE "marketplace_products"
  ADD COLUMN "food_compliance" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "manufacturer" TEXT,
  ADD COLUMN "batch_number" TEXT,
  ADD COLUMN "fssai_license" TEXT,
  ADD COLUMN "expiry_on" TIMESTAMPTZ(3);

ALTER TABLE "marketplace_reservations"
  ADD COLUMN "return_policy" TEXT,
  ADD COLUMN "grievance_contact" TEXT,
  ADD COLUMN "business_name" TEXT;

ALTER TABLE "marketplace_complaints"
  ADD COLUMN "acknowledged_at" TIMESTAMPTZ(3),
  ADD COLUMN "acknowledgement_due_at" TIMESTAMPTZ(3),
  ADD COLUMN "resolution_due_at" TIMESTAMPTZ(3);
