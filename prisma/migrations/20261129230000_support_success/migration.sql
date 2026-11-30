CREATE TABLE "support_tickets" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "priority" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "assignee_user_id" UUID,
  "opener_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_ticket_notes" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "author_user_id" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_ticket_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_onboarding" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "step" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "support_onboarding_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_announcements" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "published_at" TIMESTAMPTZ(3),
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_announcements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_notices" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_notices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "release_notes" (
  "id" UUID NOT NULL,
  "version" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "published_at" TIMESTAMPTZ(3),
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "release_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "knowledge_articles" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "knowledge_articles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_feedback" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "support_onboarding_gym_id_step_key" ON "support_onboarding"("gym_id", "step");
CREATE UNIQUE INDEX "release_notes_version_key" ON "release_notes"("version");
CREATE UNIQUE INDEX "knowledge_articles_code_key" ON "knowledge_articles"("code");
CREATE INDEX "support_tickets_gym_id_created_at_idx" ON "support_tickets"("gym_id", "created_at");
CREATE INDEX "support_tickets_status_created_at_idx" ON "support_tickets"("status", "created_at");
CREATE INDEX "support_ticket_notes_ticket_id_created_at_idx" ON "support_ticket_notes"("ticket_id", "created_at");
CREATE INDEX "platform_announcements_created_at_idx" ON "platform_announcements"("created_at");
CREATE INDEX "platform_notices_created_at_idx" ON "platform_notices"("created_at");
CREATE INDEX "release_notes_created_at_idx" ON "release_notes"("created_at");
CREATE INDEX "customer_feedback_gym_id_created_at_idx" ON "customer_feedback"("gym_id", "created_at");

ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assignee_user_id_fkey" FOREIGN KEY ("assignee_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_opener_user_id_fkey" FOREIGN KEY ("opener_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_ticket_notes" ADD CONSTRAINT "support_ticket_notes_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_ticket_notes" ADD CONSTRAINT "support_ticket_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_onboarding" ADD CONSTRAINT "support_onboarding_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_onboarding" ADD CONSTRAINT "support_onboarding_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_announcements" ADD CONSTRAINT "platform_announcements_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_notices" ADD CONSTRAINT "platform_notices_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "release_notes" ADD CONSTRAINT "release_notes_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_shape_check" CHECK (
  char_length(btrim("subject")) BETWEEN 1 AND 120
  AND char_length(btrim("body")) BETWEEN 1 AND 2000
  AND "priority" IN ('low', 'normal', 'high', 'urgent')
  AND "status" IN ('open', 'assigned', 'waiting', 'resolved', 'closed')
  AND ("status" <> 'assigned' OR "assignee_user_id" IS NOT NULL)
);

ALTER TABLE "support_ticket_notes" ADD CONSTRAINT "support_ticket_notes_shape_check" CHECK (
  char_length(btrim("body")) BETWEEN 1 AND 1000
);

ALTER TABLE "support_onboarding" ADD CONSTRAINT "support_onboarding_shape_check" CHECK (
  "step" IN ('account', 'profile', 'subscription', 'staff', 'website')
  AND "status" IN ('pending', 'done')
);

ALTER TABLE "platform_announcements" ADD CONSTRAINT "platform_announcements_shape_check" CHECK (
  char_length(btrim("title")) BETWEEN 1 AND 120
  AND char_length(btrim("body")) BETWEEN 1 AND 2000
  AND (
    ("status" = 'draft' AND "published_at" IS NULL)
    OR ("status" = 'published' AND "published_at" IS NOT NULL)
  )
);

ALTER TABLE "platform_notices" ADD CONSTRAINT "platform_notices_shape_check" CHECK (
  char_length(btrim("title")) BETWEEN 1 AND 120
  AND char_length(btrim("body")) BETWEEN 1 AND 2000
);

ALTER TABLE "release_notes" ADD CONSTRAINT "release_notes_shape_check" CHECK (
  "version" ~ '^[A-Za-z0-9._-]{1,40}$'
  AND char_length(btrim("title")) BETWEEN 1 AND 120
  AND char_length(btrim("body")) BETWEEN 1 AND 4000
  AND (
    ("status" = 'draft' AND "published_at" IS NULL)
    OR ("status" = 'published' AND "published_at" IS NOT NULL)
  )
);

ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_shape_check" CHECK (
  "code" ~ '^[a-z0-9-]{1,40}$'
  AND char_length(btrim("title")) BETWEEN 1 AND 120
  AND char_length(btrim("body")) BETWEEN 1 AND 8000
  AND "status" IN ('draft', 'published')
);

ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_shape_check" CHECK (
  "rating" BETWEEN 1 AND 5
  AND char_length(btrim("comment")) BETWEEN 1 AND 1000
  AND "status" IN ('new', 'reviewed', 'archived')
);
