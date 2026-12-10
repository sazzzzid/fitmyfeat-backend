ALTER TABLE "gyms" ADD COLUMN "gym_code" TEXT;
ALTER TABLE "members" ADD COLUMN "member_code" TEXT;

WITH numbered AS (
  SELECT "id", lpad((row_number() OVER (ORDER BY "id") - 1)::text, 4, '0') AS code
  FROM "gyms"
)
UPDATE "gyms"
SET "gym_code" = numbered.code
FROM numbered
WHERE "gyms"."id" = numbered."id";

WITH numbered AS (
  SELECT
    "id",
    lpad(row_number() OVER (PARTITION BY "gym_id" ORDER BY "created_at", "id")::text, 4, '0') AS code
  FROM "members"
)
UPDATE "members"
SET "member_code" = numbered.code
FROM numbered
WHERE "members"."id" = numbered."id";

ALTER TABLE "gyms" ALTER COLUMN "gym_code" SET NOT NULL;
ALTER TABLE "members" ALTER COLUMN "member_code" SET NOT NULL;

CREATE UNIQUE INDEX "gyms_gym_code_key" ON "gyms"("gym_code");
CREATE UNIQUE INDEX "members_gym_id_member_code_key" ON "members"("gym_id", "member_code");

ALTER TABLE "gyms"
  ADD CONSTRAINT "gyms_gym_code_check" CHECK ("gym_code" ~ '^[0-9]{4}$');

ALTER TABLE "members"
  ADD CONSTRAINT "members_member_code_check" CHECK (
    "member_code" ~ '^[0-9]{4}$' AND "member_code" <> '0000'
  );
