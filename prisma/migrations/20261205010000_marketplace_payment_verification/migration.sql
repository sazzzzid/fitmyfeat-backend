-- AlterEnum
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'payment_mismatch';

-- AlterTable
ALTER TABLE "marketplace_reservations"
  ADD COLUMN "payment_escalated_at" TIMESTAMPTZ(3);

ALTER TABLE "marketplace_payment_proofs"
  ALTER COLUMN "stored_name" DROP NOT NULL,
  ALTER COLUMN "content_type" DROP NOT NULL,
  ALTER COLUMN "size_bytes" DROP NOT NULL,
  ADD COLUMN "amount_paise" INTEGER,
  ADD COLUMN "utr" TEXT,
  ADD COLUMN "utr_key" TEXT,
  ADD COLUMN "paid_at" TIMESTAMPTZ(3),
  ADD COLUMN "payer_upi" TEXT,
  ADD COLUMN "paid_to_upi" TEXT,
  ADD COLUMN "comment" TEXT,
  ADD COLUMN "review_state" TEXT NOT NULL DEFAULT 'under_review',
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "screenshot_sha256" TEXT,
  ADD COLUMN "duplicate_utr" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "duplicate_screenshot" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "idempotency_key" TEXT,
  ADD COLUMN "actor_user_id" UUID,
  ADD COLUMN "attempt_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "last_bank_status" TEXT;

ALTER TABLE "marketplace_reconciliations"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'wrong_account';

ALTER TABLE "marketplace_payment_proofs"
  ADD CONSTRAINT "marketplace_payment_proofs_amount_positive"
  CHECK ("amount_paise" IS NULL OR ("amount_paise" >= 1 AND "amount_paise" <= 2147483647)),
  ADD CONSTRAINT "marketplace_payment_proofs_review_state"
  CHECK ("review_state" IN ('under_review', 'mismatch', 'reconciliation', 'rejected', 'approved', 'duplicate_payment')),
  ADD CONSTRAINT "marketplace_payment_proofs_bank_status"
  CHECK ("last_bank_status" IS NULL OR "last_bank_status" IN ('credited', 'pending', 'failed')),
  ADD CONSTRAINT "marketplace_payment_proofs_screenshot_pair"
  CHECK (
    ("stored_name" IS NULL AND "content_type" IS NULL AND "size_bytes" IS NULL)
    OR (
      "stored_name" IS NOT NULL
      AND "content_type" IS NOT NULL
      AND "size_bytes" IS NOT NULL
      AND "size_bytes" >= 1
      AND "size_bytes" <= 5000000
    )
  ),
  ADD CONSTRAINT "marketplace_payment_proofs_attempt_positive"
  CHECK ("attempt_number" >= 1);

ALTER TABLE "marketplace_reconciliations"
  ADD CONSTRAINT "marketplace_reconciliations_kind"
  CHECK ("kind" IN ('wrong_account', 'duplicate_payment', 'mistaken_approval', 'correction'));

CREATE UNIQUE INDEX "marketplace_payment_proofs_gym_idempotency"
  ON "marketplace_payment_proofs"("gym_id", "idempotency_key");

CREATE UNIQUE INDEX "marketplace_payment_proofs_approved_utr"
  ON "marketplace_payment_proofs"("utr_key")
  WHERE "review_state" = 'approved';

CREATE INDEX "marketplace_payment_proofs_utr_key_idx"
  ON "marketplace_payment_proofs"("utr_key");

CREATE INDEX "marketplace_payment_proofs_screenshot_sha256_idx"
  ON "marketplace_payment_proofs"("screenshot_sha256");

CREATE TABLE "marketplace_payment_notes" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "proof_id" UUID,
  "actor_user_id" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_payment_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "marketplace_payment_notes_reservation_id_created_at_idx"
  ON "marketplace_payment_notes"("reservation_id", "created_at");

ALTER TABLE "marketplace_payment_notes"
  ADD CONSTRAINT "marketplace_payment_notes_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_payment_notes_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_payment_notes_proof_id_fkey"
  FOREIGN KEY ("proof_id") REFERENCES "marketplace_payment_proofs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_payment_notes_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
