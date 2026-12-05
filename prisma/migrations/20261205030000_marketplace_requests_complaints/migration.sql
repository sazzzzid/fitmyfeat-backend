CREATE TABLE "marketplace_product_requests" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "request_number" TEXT NOT NULL,
  "product_name" TEXT NOT NULL,
  "product_name_key" TEXT NOT NULL,
  "brand" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category_label" TEXT NOT NULL,
  "variant_label" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "budget_paise" INTEGER,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'submitted',
  "product_id" UUID,
  "duplicate_of_id" UUID,
  "flagged_at" TIMESTAMPTZ(3),
  "flag_reason" TEXT,
  "escalated_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "marketplace_product_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_product_request_images" (
  "id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "stored_name" TEXT NOT NULL,
  "content_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_product_request_images_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_product_request_notes" (
  "id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_product_request_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_cancellations" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "member_id" UUID,
  "request_number" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "escalated_at" TIMESTAMPTZ(3),
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "marketplace_cancellations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_refunds" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "cancellation_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "advance_paise" INTEGER NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "method" TEXT,
  "transaction_reference" TEXT,
  "refunded_at" TIMESTAMPTZ(3),
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "stored_name" TEXT,
  "content_type" TEXT,
  "size_bytes" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "marketplace_refunds_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_complaints" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "reservation_id" UUID,
  "ticket_number" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'submitted',
  "assigned_user_id" UUID NOT NULL,
  "resolution" TEXT,
  "escalated_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "marketplace_complaints_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_complaint_images" (
  "id" UUID NOT NULL,
  "complaint_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "stored_name" TEXT NOT NULL,
  "content_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_complaint_images_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_complaint_notes" (
  "id" UUID NOT NULL,
  "complaint_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_complaint_notes_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "marketplace_product_requests"
  ADD CONSTRAINT "marketplace_product_requests_status" CHECK ("status" IN ('submitted', 'in_review', 'rejected', 'not_available', 'contact_member', 'quoted', 'product_available', 'closed')),
  ADD CONSTRAINT "marketplace_product_requests_quantity" CHECK ("quantity" >= 1 AND "quantity" <= 100),
  ADD CONSTRAINT "marketplace_product_requests_budget" CHECK ("budget_paise" IS NULL OR ("budget_paise" >= 1 AND "budget_paise" <= 2147483647));

ALTER TABLE "marketplace_cancellations"
  ADD CONSTRAINT "marketplace_cancellations_status" CHECK ("status" IN ('requested', 'in_review', 'approved', 'rejected')),
  ADD CONSTRAINT "marketplace_cancellations_reason" CHECK ("reason" IN ('member_changed_mind', 'cannot_visit', 'no_longer_required', 'product_not_available', 'wrong_product', 'product_damaged', 'payment_issue', 'gym_cancelled', 'other'));

ALTER TABLE "marketplace_refunds"
  ADD CONSTRAINT "marketplace_refunds_status" CHECK ("status" IN ('requested', 'approved', 'refund_pending', 'refunded', 'rejected', 'failed')),
  ADD CONSTRAINT "marketplace_refunds_amounts" CHECK ("advance_paise" >= 0 AND "amount_paise" >= 1 AND "amount_paise" <= 2147483647),
  ADD CONSTRAINT "marketplace_refunds_method" CHECK ("method" IS NULL OR "method" IN ('cash', 'upi', 'card', 'other')),
  ADD CONSTRAINT "marketplace_refunds_screenshot" CHECK (
    ("stored_name" IS NULL AND "content_type" IS NULL AND "size_bytes" IS NULL)
    OR ("stored_name" IS NOT NULL AND "content_type" IS NOT NULL AND "size_bytes" >= 1 AND "size_bytes" <= 5000000)
  );

ALTER TABLE "marketplace_complaints"
  ADD CONSTRAINT "marketplace_complaints_status" CHECK ("status" IN ('submitted', 'investigating', 'escalated', 'resolved', 'closed')),
  ADD CONSTRAINT "marketplace_complaints_category" CHECK ("category" IN ('payment_not_verified', 'incorrect_recipient', 'wrong_product', 'product_not_available', 'quality_issue', 'damaged_product', 'refund_not_received', 'owner_not_responding', 'description_mismatch', 'other'));

CREATE UNIQUE INDEX "marketplace_product_requests_request_number_key" ON "marketplace_product_requests"("request_number");
CREATE INDEX "marketplace_product_requests_gym_id_status_idx" ON "marketplace_product_requests"("gym_id", "status");
CREATE INDEX "marketplace_product_requests_member_id_product_name_key_idx" ON "marketplace_product_requests"("member_id", "product_name_key");
CREATE INDEX "marketplace_product_request_images_request_id_idx" ON "marketplace_product_request_images"("request_id");
CREATE INDEX "marketplace_product_request_notes_request_id_created_at_idx" ON "marketplace_product_request_notes"("request_id", "created_at");
CREATE UNIQUE INDEX "marketplace_cancellations_request_number_key" ON "marketplace_cancellations"("request_number");
CREATE INDEX "marketplace_cancellations_gym_id_status_idx" ON "marketplace_cancellations"("gym_id", "status");
CREATE INDEX "marketplace_cancellations_reservation_id_idx" ON "marketplace_cancellations"("reservation_id");
CREATE UNIQUE INDEX "marketplace_refunds_cancellation_id_key" ON "marketplace_refunds"("cancellation_id");
CREATE INDEX "marketplace_refunds_gym_id_status_idx" ON "marketplace_refunds"("gym_id", "status");
CREATE UNIQUE INDEX "marketplace_complaints_ticket_number_key" ON "marketplace_complaints"("ticket_number");
CREATE INDEX "marketplace_complaints_gym_id_status_idx" ON "marketplace_complaints"("gym_id", "status");
CREATE INDEX "marketplace_complaint_images_complaint_id_idx" ON "marketplace_complaint_images"("complaint_id");
CREATE INDEX "marketplace_complaint_notes_complaint_id_created_at_idx" ON "marketplace_complaint_notes"("complaint_id", "created_at");

ALTER TABLE "marketplace_product_requests"
  ADD CONSTRAINT "marketplace_product_requests_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_product_requests_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_product_requests_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_product_requests_duplicate_of_id_fkey" FOREIGN KEY ("duplicate_of_id") REFERENCES "marketplace_product_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_product_request_images"
  ADD CONSTRAINT "marketplace_product_request_images_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "marketplace_product_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_product_request_notes"
  ADD CONSTRAINT "marketplace_product_request_notes_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "marketplace_product_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_product_request_notes_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_cancellations"
  ADD CONSTRAINT "marketplace_cancellations_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_cancellations_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_cancellations_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_cancellations_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_refunds"
  ADD CONSTRAINT "marketplace_refunds_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_refunds_cancellation_id_fkey" FOREIGN KEY ("cancellation_id") REFERENCES "marketplace_cancellations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_refunds_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_complaints"
  ADD CONSTRAINT "marketplace_complaints_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_complaints_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_complaints_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_complaints_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_complaint_images"
  ADD CONSTRAINT "marketplace_complaint_images_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "marketplace_complaints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_complaint_notes"
  ADD CONSTRAINT "marketplace_complaint_notes_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "marketplace_complaints"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_complaint_notes_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
