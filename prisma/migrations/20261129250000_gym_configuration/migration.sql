CREATE TABLE "gym_configurations" (
  "gym_id" UUID NOT NULL,
  "phone" TEXT,
  "public_email" TEXT,
  "opening_time" TEXT,
  "closing_time" TEXT,
  "primary_color" TEXT NOT NULL DEFAULT '#111827',
  "accent_color" TEXT NOT NULL DEFAULT '#2563eb',
  "policies" TEXT,
  "facilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "settings" JSONB NOT NULL DEFAULT '{}',
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "gym_configurations_pkey" PRIMARY KEY ("gym_id")
);

CREATE TABLE "gym_holidays" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "holiday_on" DATE NOT NULL,
  "note" TEXT,
  CONSTRAINT "gym_holidays_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gym_branches" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "phone" TEXT,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "gym_branches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gym_holidays_gym_id_holiday_on_key" ON "gym_holidays"("gym_id", "holiday_on");
CREATE INDEX "gym_branches_gym_id_idx" ON "gym_branches"("gym_id");

ALTER TABLE "gym_configurations" ADD CONSTRAINT "gym_configurations_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gym_holidays" ADD CONSTRAINT "gym_holidays_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gym_branches" ADD CONSTRAINT "gym_branches_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gym_configurations" ADD CONSTRAINT "gym_configurations_shape_check" CHECK (
  ("phone" IS NULL OR char_length(btrim("phone")) BETWEEN 1 AND 40)
  AND ("public_email" IS NULL OR char_length("public_email") BETWEEN 3 AND 254)
  AND ("opening_time" IS NULL OR "opening_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("closing_time" IS NULL OR "closing_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND "primary_color" ~ '^#[0-9a-f]{6}$'
  AND "accent_color" ~ '^#[0-9a-f]{6}$'
  AND ("policies" IS NULL OR char_length(btrim("policies")) BETWEEN 1 AND 4000)
);

ALTER TABLE "gym_holidays" ADD CONSTRAINT "gym_holidays_shape_check" CHECK (
  char_length(btrim("name")) BETWEEN 1 AND 80
  AND ("note" IS NULL OR char_length(btrim("note")) BETWEEN 1 AND 200)
);

ALTER TABLE "gym_branches" ADD CONSTRAINT "gym_branches_shape_check" CHECK (
  char_length(btrim("name")) BETWEEN 1 AND 80
  AND char_length(btrim("address")) BETWEEN 1 AND 200
  AND ("phone" IS NULL OR char_length(btrim("phone")) BETWEEN 1 AND 40)
);
