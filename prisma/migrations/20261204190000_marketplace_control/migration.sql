-- CreateEnum
CREATE TYPE "marketplace_product_status" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "marketplace_reservation_status" AS ENUM ('reserved', 'paid', 'fulfilled', 'cancelled');

-- CreateTable
CREATE TABLE "marketplace_settings" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_gyms" (
    "gym_id" UUID NOT NULL,
    "permission_enabled" BOOLEAN NOT NULL DEFAULT false,
    "owner_permission_granted" BOOLEAN NOT NULL DEFAULT false,
    "suspended_at" TIMESTAMPTZ(3),
    "suspension_reason" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_gyms_pkey" PRIMARY KEY ("gym_id")
);

-- CreateTable
CREATE TABLE "marketplace_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_products" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "marketplace_product_status" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_reservations" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "status" "marketplace_reservation_status" NOT NULL DEFAULT 'reserved',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_changes" (
    "id" UUID NOT NULL,
    "gym_id" UUID,
    "actor_user_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_categories_name_key" ON "marketplace_categories"("name");

-- CreateIndex
CREATE INDEX "marketplace_products_gym_id_idx" ON "marketplace_products"("gym_id");

-- CreateIndex
CREATE INDEX "marketplace_reservations_gym_id_status_idx" ON "marketplace_reservations"("gym_id", "status");

-- CreateIndex
CREATE INDEX "marketplace_changes_created_at_idx" ON "marketplace_changes"("created_at");

-- CreateIndex
CREATE INDEX "marketplace_changes_gym_id_created_at_idx" ON "marketplace_changes"("gym_id", "created_at");

-- AddForeignKey
ALTER TABLE "marketplace_gyms" ADD CONSTRAINT "marketplace_gyms_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_products" ADD CONSTRAINT "marketplace_products_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_products" ADD CONSTRAINT "marketplace_products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "marketplace_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reservations" ADD CONSTRAINT "marketplace_reservations_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reservations" ADD CONSTRAINT "marketplace_reservations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_changes" ADD CONSTRAINT "marketplace_changes_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_changes" ADD CONSTRAINT "marketplace_changes_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "marketplace_settings" ("id", "enabled", "updated_at")
VALUES ('platform', false, CURRENT_TIMESTAMP);
