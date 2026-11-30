ALTER TABLE "staff_members" ADD COLUMN "phone" TEXT;
ALTER TABLE "staff_members" ADD COLUMN "bio" TEXT;

ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_profile_check" CHECK (
  ("phone" IS NULL OR char_length(btrim("phone")) BETWEEN 1 AND 40)
  AND ("bio" IS NULL OR char_length(btrim("bio")) BETWEEN 1 AND 500)
);

CREATE TABLE "member_trainers" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  CONSTRAINT "member_trainers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_shifts" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  "weekday" INTEGER NOT NULL,
  "starts" TEXT NOT NULL,
  "ends" TEXT NOT NULL,
  CONSTRAINT "staff_shifts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_attendance" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  "work_day" DATE NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "staff_attendance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_leave" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "decided_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_leave_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "member_trainers_member_id_key" ON "member_trainers"("member_id");
CREATE INDEX "member_trainers_staff_id_idx" ON "member_trainers"("staff_id");
CREATE UNIQUE INDEX "staff_shifts_staff_id_weekday_key" ON "staff_shifts"("staff_id", "weekday");
CREATE UNIQUE INDEX "staff_attendance_staff_id_work_day_key" ON "staff_attendance"("staff_id", "work_day");
CREATE INDEX "staff_leave_gym_id_status_idx" ON "staff_leave"("gym_id", "status");

ALTER TABLE "member_trainers" ADD CONSTRAINT "member_trainers_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_trainers" ADD CONSTRAINT "member_trainers_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_shape_check" CHECK (
  "weekday" BETWEEN 0 AND 6
  AND "starts" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "ends" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "ends" > "starts"
);

ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_shape_check" CHECK (
  "status" IN ('present', 'absent')
);

ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_shape_check" CHECK (
  "ends_on" >= "starts_on"
  AND char_length(btrim("reason")) BETWEEN 1 AND 200
  AND "status" IN ('requested', 'approved', 'rejected')
  AND (("status" = 'requested' AND "decided_at" IS NULL) OR ("status" <> 'requested' AND "decided_at" IS NOT NULL))
);
