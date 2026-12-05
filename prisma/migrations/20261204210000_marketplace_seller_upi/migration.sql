-- CreateEnum
CREATE TYPE "marketplace_seller_status" AS ENUM ('pending_setup', 'active', 'disabled');

-- AlterTable
ALTER TABLE "marketplace_reservations"
  ADD COLUMN "payment_method" TEXT NOT NULL DEFAULT 'recorded',
  ADD COLUMN "upi_id" TEXT,
  ADD COLUMN "beneficiary_name" TEXT,
  ADD COLUMN "payment_instruction" TEXT,
  ADD COLUMN "qr_stored_name" TEXT;

-- CreateTable
CREATE TABLE "marketplace_seller_profiles" (
    "gym_id" UUID NOT NULL,
    "status" "marketplace_seller_status" NOT NULL DEFAULT 'pending_setup',
    "seller_display_name" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "contact_number" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "upi_id" TEXT NOT NULL,
    "beneficiary_name" TEXT NOT NULL,
    "payment_instruction" TEXT NOT NULL,
    "pickup_location" TEXT NOT NULL,
    "pickup_timing" TEXT NOT NULL,
    "return_policy" TEXT NOT NULL,
    "grievance_contact" TEXT NOT NULL,
    "qr_stored_name" TEXT,
    "qr_tested_at" TIMESTAMPTZ(3),
    "qr_test_result" TEXT,
    "qr_mismatch_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "authorized_owner_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_seller_profiles_pkey" PRIMARY KEY ("gym_id")
);

-- CreateTable
CREATE TABLE "marketplace_payment_proofs" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "reservation_id" UUID NOT NULL,
    "stored_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_payment_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_reconciliations" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "reservation_id" UUID NOT NULL,
    "expected_upi" TEXT NOT NULL,
    "paid_to_upi" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketplace_payment_proofs_reservation_id_idx" ON "marketplace_payment_proofs"("reservation_id");

-- CreateIndex
CREATE INDEX "marketplace_reconciliations_gym_id_created_at_idx" ON "marketplace_reconciliations"("gym_id", "created_at");

-- AddForeignKey
ALTER TABLE "marketplace_seller_profiles" ADD CONSTRAINT "marketplace_seller_profiles_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_seller_profiles" ADD CONSTRAINT "marketplace_seller_profiles_authorized_owner_id_fkey" FOREIGN KEY ("authorized_owner_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_payment_proofs" ADD CONSTRAINT "marketplace_payment_proofs_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_payment_proofs" ADD CONSTRAINT "marketplace_payment_proofs_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reconciliations" ADD CONSTRAINT "marketplace_reconciliations_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reconciliations" ADD CONSTRAINT "marketplace_reconciliations_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
