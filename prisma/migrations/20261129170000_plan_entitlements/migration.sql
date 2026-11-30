CREATE TYPE "billing_interval" AS ENUM ('monthly', 'quarterly', 'yearly');

ALTER TYPE "subscription_status" ADD VALUE 'suspended';

ALTER TABLE "plans" ADD COLUMN "max_storage_bytes" INTEGER;
ALTER TABLE "plans" ADD COLUMN "billing_interval" "billing_interval" NOT NULL DEFAULT 'monthly';

ALTER TABLE "subscriptions" ADD COLUMN "max_storage_bytes" INTEGER;
ALTER TABLE "subscriptions" ADD COLUMN "billing_interval" "billing_interval" NOT NULL DEFAULT 'monthly';
