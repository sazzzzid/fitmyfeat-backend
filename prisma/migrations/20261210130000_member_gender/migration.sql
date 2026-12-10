-- CreateEnum
CREATE TYPE "member_gender" AS ENUM ('male', 'female', 'other');

-- AlterTable
ALTER TABLE "members" ADD COLUMN "gender" "member_gender";
