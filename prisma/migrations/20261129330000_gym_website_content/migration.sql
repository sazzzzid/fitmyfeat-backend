CREATE TABLE "gym_website_content" (
    "gym_id" UUID NOT NULL,
    "headline" TEXT,
    "intro" TEXT,
    "about" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "maps_url" TEXT,
    "seo_title" TEXT,
    "seo_description" TEXT,
    "enquiries_enabled" BOOLEAN NOT NULL DEFAULT true,
    "trials_enabled" BOOLEAN NOT NULL DEFAULT true,
    "show_plans" BOOLEAN NOT NULL DEFAULT false,
    "facilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "trainer_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "product_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "gym_website_content_pkey" PRIMARY KEY ("gym_id")
);

CREATE TABLE "website_gallery" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "stored_name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    CONSTRAINT "website_gallery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "website_testimonials" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    CONSTRAINT "website_testimonials_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "website_gallery_gym_id_sort_order_idx" ON "website_gallery"("gym_id", "sort_order");
CREATE INDEX "website_testimonials_gym_id_sort_order_idx" ON "website_testimonials"("gym_id", "sort_order");

ALTER TABLE "gym_website_content" ADD CONSTRAINT "gym_website_content_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "website_gallery" ADD CONSTRAINT "website_gallery_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "website_testimonials" ADD CONSTRAINT "website_testimonials_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gym_website_content" ADD CONSTRAINT "gym_website_content_shape" CHECK (
    ("headline" IS NULL OR char_length("headline") BETWEEN 1 AND 80)
    AND ("intro" IS NULL OR char_length("intro") BETWEEN 1 AND 300)
    AND ("about" IS NULL OR char_length("about") BETWEEN 1 AND 2000)
    AND ("phone" IS NULL OR char_length("phone") BETWEEN 1 AND 40)
    AND ("email" IS NULL OR char_length("email") BETWEEN 3 AND 80)
    AND ("address" IS NULL OR char_length("address") BETWEEN 1 AND 200)
    AND ("maps_url" IS NULL OR char_length("maps_url") BETWEEN 12 AND 200)
    AND ("seo_title" IS NULL OR char_length("seo_title") BETWEEN 1 AND 70)
    AND ("seo_description" IS NULL OR char_length("seo_description") BETWEEN 1 AND 160)
    AND cardinality("facilities") <= 30
    AND cardinality("trainer_ids") <= 30
    AND cardinality("product_ids") <= 30
);

ALTER TABLE "website_gallery" ADD CONSTRAINT "website_gallery_shape" CHECK (
    char_length("file_name") BETWEEN 1 AND 80
    AND "content_type" IN ('image/png', 'image/jpeg', 'image/webp')
    AND "size_bytes" BETWEEN 1 AND 2000000
    AND "stored_name" ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$'
    AND "sort_order" >= 0
);

ALTER TABLE "website_testimonials" ADD CONSTRAINT "website_testimonials_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND char_length("quote") BETWEEN 1 AND 300
    AND "sort_order" >= 0
);
