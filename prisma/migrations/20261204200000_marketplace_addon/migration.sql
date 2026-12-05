-- CreateEnum
CREATE TYPE "marketplace_addon_status" AS ENUM ('trialing', 'pending_payment', 'active', 'suspended', 'revoked');

-- CreateEnum
CREATE TYPE "marketplace_addon_source" AS ENUM ('purchased', 'complimentary', 'trial');

-- CreateTable
CREATE TABLE "marketplace_addon_catalog" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "monthly_price_paise" INTEGER NOT NULL,
    "quarterly_price_paise" INTEGER NOT NULL,
    "yearly_price_paise" INTEGER NOT NULL,
    "trial_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_addon_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_addon_subscriptions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "catalog_id" UUID NOT NULL,
    "source" "marketplace_addon_source" NOT NULL,
    "status" "marketplace_addon_status" NOT NULL,
    "billing_interval" "billing_interval",
    "price_paise" INTEGER,
    "current_period_start" TIMESTAMPTZ(3),
    "current_period_end" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_addon_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_addon_catalog_code_key" ON "marketplace_addon_catalog"("code");

-- CreateIndex
CREATE INDEX "marketplace_addon_subscriptions_gym_id_created_at_idx" ON "marketplace_addon_subscriptions"("gym_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_addons_one_pending_per_gym" ON "marketplace_addon_subscriptions"("gym_id") WHERE ("status" = 'pending_payment');

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_addons_one_trial_per_gym" ON "marketplace_addon_subscriptions"("gym_id") WHERE ("status" = 'trialing');

-- AddForeignKey
ALTER TABLE "marketplace_addon_subscriptions" ADD CONSTRAINT "marketplace_addon_subscriptions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_addon_subscriptions" ADD CONSTRAINT "marketplace_addon_subscriptions_catalog_id_fkey" FOREIGN KEY ("catalog_id") REFERENCES "marketplace_addon_catalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
