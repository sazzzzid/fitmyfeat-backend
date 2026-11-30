CREATE TABLE "exercises" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "instructions" TEXT,
  "media_stored_name" TEXT,
  "media_content_type" TEXT,
  "media_file_name" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exercises_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workout_templates" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workout_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workout_exercises" (
  "id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "exercise_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "sets" INTEGER NOT NULL,
  "reps" INTEGER NOT NULL,
  "rest_seconds" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "workout_exercises_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_workouts" (
  "member_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "weekdays" INTEGER[] NOT NULL,
  CONSTRAINT "member_workouts_pkey" PRIMARY KEY ("member_id")
);

CREATE TABLE "diet_templates" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "diet_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "diet_items" (
  "id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "meal" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "portion" TEXT NOT NULL,
  CONSTRAINT "diet_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_diets" (
  "member_id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  CONSTRAINT "member_diets_pkey" PRIMARY KEY ("member_id")
);

CREATE TABLE "member_progress" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "recorded_on" DATE NOT NULL,
  "weight_grams" INTEGER NOT NULL,
  "note" TEXT,
  CONSTRAINT "member_progress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "trainer_feedback" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "staff_id" UUID,
  "author_name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "trainer_feedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "exercises_gym_id_category_idx" ON "exercises"("gym_id", "category");
CREATE INDEX "workout_templates_gym_id_idx" ON "workout_templates"("gym_id");
CREATE INDEX "workout_exercises_template_id_idx" ON "workout_exercises"("template_id");
CREATE INDEX "diet_templates_gym_id_idx" ON "diet_templates"("gym_id");
CREATE INDEX "diet_items_template_id_idx" ON "diet_items"("template_id");
CREATE UNIQUE INDEX "member_progress_member_id_recorded_on_key" ON "member_progress"("member_id", "recorded_on");
CREATE INDEX "trainer_feedback_member_id_created_at_idx" ON "trainer_feedback"("member_id", "created_at");

ALTER TABLE "exercises" ADD CONSTRAINT "exercises_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "workout_templates" ADD CONSTRAINT "workout_templates_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "workout_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "workout_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "diet_templates" ADD CONSTRAINT "diet_templates_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "diet_items" ADD CONSTRAINT "diet_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "diet_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_diets" ADD CONSTRAINT "member_diets_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_diets" ADD CONSTRAINT "member_diets_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "diet_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_progress" ADD CONSTRAINT "member_progress_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_feedback" ADD CONSTRAINT "trainer_feedback_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_feedback" ADD CONSTRAINT "trainer_feedback_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "exercises" ADD CONSTRAINT "exercises_shape_check" CHECK (
  char_length(btrim("name")) BETWEEN 1 AND 80
  AND "category" IN ('chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'full_body')
  AND ("instructions" IS NULL OR char_length(btrim("instructions")) BETWEEN 1 AND 2000)
);

ALTER TABLE "workout_templates" ADD CONSTRAINT "workout_templates_shape_check" CHECK (
  char_length(btrim("name")) BETWEEN 1 AND 80
  AND ("notes" IS NULL OR char_length(btrim("notes")) BETWEEN 1 AND 500)
);

ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_shape_check" CHECK (
  "sort_order" BETWEEN 0 AND 40
  AND "sets" BETWEEN 1 AND 20
  AND "reps" BETWEEN 1 AND 100
  AND "rest_seconds" BETWEEN 0 AND 600
);

ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_shape_check" CHECK (
  cardinality("weekdays") BETWEEN 1 AND 7
);

ALTER TABLE "diet_templates" ADD CONSTRAINT "diet_templates_shape_check" CHECK (
  char_length(btrim("name")) BETWEEN 1 AND 80
  AND ("notes" IS NULL OR char_length(btrim("notes")) BETWEEN 1 AND 500)
);

ALTER TABLE "diet_items" ADD CONSTRAINT "diet_items_shape_check" CHECK (
  "sort_order" BETWEEN 0 AND 40
  AND "meal" IN ('breakfast', 'lunch', 'dinner', 'snack')
  AND char_length(btrim("name")) BETWEEN 1 AND 80
  AND char_length(btrim("portion")) BETWEEN 1 AND 40
);

ALTER TABLE "member_progress" ADD CONSTRAINT "member_progress_shape_check" CHECK (
  "weight_grams" BETWEEN 20000 AND 300000
  AND ("note" IS NULL OR char_length(btrim("note")) BETWEEN 1 AND 200)
);

ALTER TABLE "trainer_feedback" ADD CONSTRAINT "trainer_feedback_shape_check" CHECK (
  char_length(btrim("author_name")) BETWEEN 1 AND 80
  AND char_length(btrim("body")) BETWEEN 1 AND 1000
);
