CREATE TABLE "marketplace_counter_payments" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "note" TEXT,
  "actor_user_id" UUID NOT NULL,
  "idempotency_key" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_counter_payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_counter_adjustments" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marketplace_counter_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketplace_pickups" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "reservation_number" TEXT NOT NULL,
  "member_id" UUID,
  "member_name" TEXT NOT NULL,
  "member_contact" TEXT NOT NULL,
  "membership_status" TEXT NOT NULL,
  "member_confirmed" BOOLEAN NOT NULL,
  "collector_name" TEXT,
  "branch_id" UUID,
  "member_branch_id" UUID,
  "branch_changed" BOOLEAN NOT NULL,
  "product_name" TEXT NOT NULL,
  "product_sku" TEXT,
  "quantity" INTEGER NOT NULL,
  "total_paise" INTEGER NOT NULL,
  "advance_paise" INTEGER NOT NULL,
  "balance_paise" INTEGER NOT NULL,
  "adjustment_paise" INTEGER NOT NULL,
  "final_paise" INTEGER NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "picked_up_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "marketplace_pickups_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "marketplace_counter_payments"
  ADD CONSTRAINT "marketplace_counter_payments_kind" CHECK ("kind" IN ('advance', 'balance')),
  ADD CONSTRAINT "marketplace_counter_payments_method" CHECK ("method" IN ('cash', 'upi', 'card', 'other')),
  ADD CONSTRAINT "marketplace_counter_payments_amount" CHECK (
    ("kind" = 'advance' AND "amount_paise" >= 0 AND "amount_paise" <= 2147483647)
    OR ("kind" = 'balance' AND "amount_paise" >= 1 AND "amount_paise" <= 2147483647)
  );

ALTER TABLE "marketplace_counter_adjustments"
  ADD CONSTRAINT "marketplace_counter_adjustments_amount" CHECK ("amount_paise" <> 0);

ALTER TABLE "marketplace_pickups"
  ADD CONSTRAINT "marketplace_pickups_amounts" CHECK (
    "quantity" >= 1
    AND "total_paise" >= 0
    AND "advance_paise" >= 0
    AND "balance_paise" >= 0
    AND "final_paise" = "advance_paise" + "balance_paise"
    AND "final_paise" = "total_paise" + "adjustment_paise"
  ),
  ADD CONSTRAINT "marketplace_pickups_collector" CHECK (
    ("member_confirmed" = true AND "collector_name" IS NULL)
    OR ("member_confirmed" = false AND "collector_name" IS NOT NULL)
  );

CREATE UNIQUE INDEX "marketplace_counter_payments_one_advance"
  ON "marketplace_counter_payments"("reservation_id")
  WHERE "kind" = 'advance';

CREATE UNIQUE INDEX "marketplace_counter_payments_gym_idempotency"
  ON "marketplace_counter_payments"("gym_id", "idempotency_key");

CREATE INDEX "marketplace_counter_payments_reservation_id_created_at_idx"
  ON "marketplace_counter_payments"("reservation_id", "created_at");

CREATE INDEX "marketplace_counter_adjustments_reservation_id_created_at_idx"
  ON "marketplace_counter_adjustments"("reservation_id", "created_at");

CREATE UNIQUE INDEX "marketplace_pickups_reservation_id_key"
  ON "marketplace_pickups"("reservation_id");

CREATE UNIQUE INDEX "marketplace_pickups_gym_idempotency"
  ON "marketplace_pickups"("gym_id", "idempotency_key");

CREATE INDEX "marketplace_pickups_gym_id_picked_up_at_idx"
  ON "marketplace_pickups"("gym_id", "picked_up_at");

ALTER TABLE "marketplace_counter_payments"
  ADD CONSTRAINT "marketplace_counter_payments_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_counter_payments_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_counter_payments_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_counter_adjustments"
  ADD CONSTRAINT "marketplace_counter_adjustments_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_counter_adjustments_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_counter_adjustments_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketplace_pickups"
  ADD CONSTRAINT "marketplace_pickups_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_pickups_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "marketplace_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "marketplace_pickups_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "marketplace_counter_payments" (
  "id", "gym_id", "reservation_id", "kind", "method", "amount_paise", "actor_user_id", "created_at"
)
SELECT gen_random_uuid(), reservation."gym_id", reservation."id", 'advance', 'upi', reservation."advance_paise", gym."owner_id", CURRENT_TIMESTAMP
FROM "marketplace_reservations" AS reservation
JOIN "gyms" AS gym ON gym."id" = reservation."gym_id"
WHERE reservation."status" IN ('payment_verified', 'ready_for_pickup', 'picked_up', 'paid', 'fulfilled');
