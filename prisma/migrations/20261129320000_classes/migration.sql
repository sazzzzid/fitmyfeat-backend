CREATE TABLE "fitness_classes" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "capacity" INTEGER NOT NULL,
    "trainer_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fitness_classes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "class_slots" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "starts" TEXT NOT NULL,
    "ends" TEXT NOT NULL,
    CONSTRAINT "class_slots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "class_sessions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "session_on" DATE NOT NULL,
    "starts" TEXT NOT NULL,
    "ends" TEXT NOT NULL,
    CONSTRAINT "class_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "class_bookings" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "class_bookings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "fitness_classes_gym_id_idx" ON "fitness_classes"("gym_id");
CREATE UNIQUE INDEX "class_slots_class_id_weekday_starts_key" ON "class_slots"("class_id", "weekday", "starts");
CREATE UNIQUE INDEX "class_sessions_class_id_session_on_starts_key" ON "class_sessions"("class_id", "session_on", "starts");
CREATE INDEX "class_sessions_gym_id_session_on_idx" ON "class_sessions"("gym_id", "session_on");
CREATE INDEX "class_bookings_session_id_status_idx" ON "class_bookings"("session_id", "status");
CREATE UNIQUE INDEX "class_bookings_one_open" ON "class_bookings"("session_id", "member_id") WHERE "status" <> 'cancelled';

ALTER TABLE "fitness_classes" ADD CONSTRAINT "fitness_classes_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fitness_classes" ADD CONSTRAINT "fitness_classes_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "class_slots" ADD CONSTRAINT "class_slots_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "fitness_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "fitness_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "class_bookings" ADD CONSTRAINT "class_bookings_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "class_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "class_bookings" ADD CONSTRAINT "class_bookings_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fitness_classes" ADD CONSTRAINT "fitness_classes_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND ("description" IS NULL OR char_length("description") BETWEEN 1 AND 500)
    AND "capacity" BETWEEN 1 AND 100
);

ALTER TABLE "class_slots" ADD CONSTRAINT "class_slots_shape" CHECK (
    "weekday" BETWEEN 0 AND 6
    AND "starts" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "ends" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "ends" > "starts"
);

ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_shape" CHECK (
    "starts" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "ends" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "ends" > "starts"
);

ALTER TABLE "class_bookings" ADD CONSTRAINT "class_bookings_shape" CHECK (
    "status" IN ('requested', 'approved', 'waiting', 'cancelled', 'attended', 'missed')
);
