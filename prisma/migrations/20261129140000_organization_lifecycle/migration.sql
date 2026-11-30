ALTER TYPE "gym_status" ADD VALUE 'inactive';
ALTER TYPE "gym_status" ADD VALUE 'suspended';
ALTER TYPE "gym_status" ADD VALUE 'archived';

ALTER TABLE "gyms" ADD COLUMN "verified_at" TIMESTAMPTZ(3);
ALTER TABLE "gyms" ADD COLUMN "archived_at" TIMESTAMPTZ(3);
