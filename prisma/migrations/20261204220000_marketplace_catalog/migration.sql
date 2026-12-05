-- AlterEnum
ALTER TYPE "marketplace_product_status" ADD VALUE 'pending_review';
ALTER TYPE "marketplace_product_status" ADD VALUE 'approved';
ALTER TYPE "marketplace_product_status" ADD VALUE 'paused';
ALTER TYPE "marketplace_product_status" ADD VALUE 'out_of_stock';
ALTER TYPE "marketplace_product_status" ADD VALUE 'archived';
ALTER TYPE "marketplace_product_status" ADD VALUE 'suspended';

-- AlterTable
ALTER TABLE "marketplace_categories"
  ADD COLUMN "requires_approval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "restricted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "marketplace_products"
  ADD COLUMN "brand" TEXT,
  ADD COLUMN "description" TEXT,
  ADD COLUMN "sku" TEXT,
  ADD COLUMN "sku_key" TEXT,
  ADD COLUMN "regular_price_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "selling_price_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "non_discounted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "availability" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "pickup_location" TEXT,
  ADD COLUMN "variants" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "approved_at" TIMESTAMPTZ(3);

UPDATE "marketplace_products"
SET "sku" = 'legacy-' || "id"::text,
    "sku_key" = 'legacy-' || "id"::text
WHERE "sku" IS NULL;

ALTER TABLE "marketplace_products" ALTER COLUMN "sku" SET NOT NULL;
ALTER TABLE "marketplace_products" ALTER COLUMN "sku_key" SET NOT NULL;

-- AlterTable
ALTER TABLE "marketplace_reservations"
  ADD COLUMN "product_name" TEXT,
  ADD COLUMN "product_sku" TEXT,
  ADD COLUMN "regular_price_paise" INTEGER,
  ADD COLUMN "selling_price_paise" INTEGER,
  ADD COLUMN "image_stored_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "marketplace_product_images" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "stored_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_product_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_content_policies" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "phrase" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_content_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_product_reports" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_product_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_product_document_requests" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_product_document_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_product_documents" (
    "id" UUID NOT NULL,
    "request_id" UUID,
    "product_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "stored_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_product_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "marketplace_products_gym_id_sku_key_key" ON "marketplace_products"("gym_id", "sku_key");
CREATE INDEX "marketplace_product_images_product_id_idx" ON "marketplace_product_images"("product_id");
CREATE UNIQUE INDEX "marketplace_content_policies_kind_phrase_key" ON "marketplace_content_policies"("kind", "phrase");
CREATE INDEX "marketplace_product_reports_product_id_idx" ON "marketplace_product_reports"("product_id");
CREATE INDEX "marketplace_product_document_requests_product_id_idx" ON "marketplace_product_document_requests"("product_id");
CREATE INDEX "marketplace_product_documents_product_id_idx" ON "marketplace_product_documents"("product_id");

ALTER TABLE "marketplace_product_images" ADD CONSTRAINT "marketplace_product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_product_reports" ADD CONSTRAINT "marketplace_product_reports_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_product_document_requests" ADD CONSTRAINT "marketplace_product_document_requests_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "marketplace_product_documents" ADD CONSTRAINT "marketplace_product_documents_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "marketplace_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
