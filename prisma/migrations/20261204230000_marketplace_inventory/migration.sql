-- AlterEnum
ALTER TYPE "marketplace_reservation_status" ADD VALUE 'expired';

-- AlterTable
ALTER TABLE "marketplace_reservations"
  ADD COLUMN "branch_id" UUID,
  ADD COLUMN "hold_expires_at" TIMESTAMPTZ(3);

-- Existing quantity was reduced when a reservation was created. Restore those
-- units so quantity means stock on hand. Reserved units are counted from
-- reservations instead.
UPDATE "marketplace_products" AS product
SET "quantity" = "quantity" + COALESCE((
  SELECT COUNT(*)::int
  FROM "marketplace_reservations" AS reservation
  WHERE reservation."product_id" = product."id"
    AND reservation."status" IN ('reserved', 'paid')
), 0);

ALTER TABLE "marketplace_products"
  ADD CONSTRAINT "marketplace_products_quantity_nonnegative" CHECK ("quantity" >= 0);

-- CreateTable
CREATE TABLE "marketplace_branch_stocks" (
    "product_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "stock_on_hand" INTEGER NOT NULL,
    "availability" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "marketplace_branch_stocks_pkey" PRIMARY KEY ("product_id", "branch_id")
);

-- CreateTable
CREATE TABLE "marketplace_stock_movements" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "branch_id" UUID,
    "reservation_id" UUID,
    "action" TEXT NOT NULL,
    "quantity_before" INTEGER NOT NULL,
    "quantity_after" INTEGER NOT NULL,
    "reserved_before" INTEGER NOT NULL,
    "reserved_after" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "marketplace_stock_movements_product_id_created_at_idx" ON "marketplace_stock_movements"("product_id", "created_at");
CREATE UNIQUE INDEX "marketplace_stock_movements_gym_idempotency_key" ON "marketplace_stock_movements"("gym_id", "idempotency_key");

ALTER TABLE "marketplace_branch_stocks" ADD CONSTRAINT "marketplace_branch_stocks_stock_nonnegative" CHECK ("stock_on_hand" >= 0);
ALTER TABLE "marketplace_reservations" ADD CONSTRAINT "marketplace_reservations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "gym_branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_branch_stocks" ADD CONSTRAINT "marketplace_branch_stocks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_branch_stocks" ADD CONSTRAINT "marketplace_branch_stocks_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "gym_branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_stock_movements" ADD CONSTRAINT "marketplace_stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_stock_movements" ADD CONSTRAINT "marketplace_stock_movements_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
