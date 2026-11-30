ALTER TABLE "membership_products" ADD COLUMN "plan_interval" TEXT;
ALTER TABLE "membership_products" ADD COLUMN "benefits" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "membership_products" ADD COLUMN "rules" TEXT;

ALTER TABLE "membership_products" ADD CONSTRAINT "membership_products_plan_check" CHECK (
  ("plan_interval" IS NULL OR "plan_interval" IN ('monthly', 'quarterly', 'yearly'))
  AND ("rules" IS NULL OR char_length(btrim("rules")) BETWEEN 1 AND 2000)
);

CREATE TABLE "membership_extensions" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "membership_id" UUID NOT NULL,
  "days" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "membership_extensions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "membership_cancellations" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "membership_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_at" TIMESTAMPTZ(3),
  CONSTRAINT "membership_cancellations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "membership_extensions_member_id_idx" ON "membership_extensions"("member_id");
CREATE INDEX "membership_cancellations_gym_id_status_idx" ON "membership_cancellations"("gym_id", "status");
CREATE UNIQUE INDEX "membership_cancellations_one_open" ON "membership_cancellations"("member_id") WHERE "status" = 'requested';

ALTER TABLE "membership_extensions" ADD CONSTRAINT "membership_extensions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "membership_extensions" ADD CONSTRAINT "membership_extensions_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "membership_cancellations" ADD CONSTRAINT "membership_cancellations_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "membership_cancellations" ADD CONSTRAINT "membership_cancellations_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "membership_extensions" ADD CONSTRAINT "membership_extensions_shape_check" CHECK (
  "days" BETWEEN 1 AND 90
);

ALTER TABLE "membership_cancellations" ADD CONSTRAINT "membership_cancellations_shape_check" CHECK (
  char_length(btrim("reason")) BETWEEN 1 AND 500
  AND "status" IN ('requested', 'approved', 'rejected')
  AND (("status" = 'requested' AND "decided_at" IS NULL) OR ("status" <> 'requested' AND "decided_at" IS NOT NULL))
);
