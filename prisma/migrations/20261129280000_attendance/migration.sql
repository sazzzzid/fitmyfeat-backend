ALTER TABLE "members" ADD COLUMN "attendance_code" TEXT;

CREATE UNIQUE INDEX "members_attendance_code_key" ON "members"("attendance_code");

ALTER TABLE "members" ADD CONSTRAINT "members_attendance_code_check" CHECK (
  "attendance_code" IS NULL OR "attendance_code" ~ '^ffq_[0-9a-f]{32}$'
);

CREATE TABLE "attendance_visits" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "source" TEXT NOT NULL,
  "checked_in_at" TIMESTAMPTZ(3) NOT NULL,
  "checked_out_at" TIMESTAMPTZ(3),
  "note" TEXT,
  "corrected_at" TIMESTAMPTZ(3),
  CONSTRAINT "attendance_visits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "attendance_visits_gym_id_checked_in_at_idx" ON "attendance_visits"("gym_id", "checked_in_at");
CREATE INDEX "attendance_visits_member_id_checked_in_at_idx" ON "attendance_visits"("member_id", "checked_in_at");
CREATE UNIQUE INDEX "attendance_visits_one_open" ON "attendance_visits"("member_id") WHERE "checked_out_at" IS NULL;

ALTER TABLE "attendance_visits" ADD CONSTRAINT "attendance_visits_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendance_visits" ADD CONSTRAINT "attendance_visits_shape_check" CHECK (
  "source" IN ('manual', 'qr')
  AND ("checked_out_at" IS NULL OR "checked_out_at" >= "checked_in_at")
  AND ("note" IS NULL OR char_length(btrim("note")) BETWEEN 1 AND 200)
);
