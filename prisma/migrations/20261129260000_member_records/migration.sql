CREATE TYPE "member_account_status" AS ENUM ('active', 'inactive', 'suspended');

ALTER TABLE "members" ADD COLUMN "account_status" "member_account_status" NOT NULL DEFAULT 'active';
ALTER TABLE "members" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "members" ADD COLUMN "branch_id" UUID;

CREATE INDEX "members_branch_id_idx" ON "members"("branch_id");

ALTER TABLE "members" ADD CONSTRAINT "members_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "gym_branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "member_documents" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "file_name" TEXT NOT NULL,
  "content_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "stored_name" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_notes" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_activities" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_activities_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "member_documents_member_id_idx" ON "member_documents"("member_id");
CREATE INDEX "member_notes_member_id_idx" ON "member_notes"("member_id");
CREATE INDEX "member_activities_member_id_created_at_idx" ON "member_activities"("member_id", "created_at");

ALTER TABLE "member_documents" ADD CONSTRAINT "member_documents_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_documents" ADD CONSTRAINT "member_documents_shape_check" CHECK (
  char_length(btrim("file_name")) BETWEEN 1 AND 80
  AND "content_type" IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')
  AND "size_bytes" BETWEEN 1 AND 2000000
  AND "stored_name" ~ '^[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
);

ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_shape_check" CHECK (
  char_length("body") BETWEEN 1 AND 1000
);

ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_shape_check" CHECK (
  "kind" IN ('status', 'note', 'document', 'transfer')
  AND char_length(btrim("label")) BETWEEN 1 AND 200
);
