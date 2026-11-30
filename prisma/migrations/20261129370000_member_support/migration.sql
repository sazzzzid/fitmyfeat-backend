CREATE TABLE "member_issues" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "member_issues_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_issue_notes" (
    "id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "member_issue_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_feedback" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "member_feedback_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "trainer_messages" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "delivery" TEXT NOT NULL DEFAULT 'recorded',
    "sent" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trainer_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gym_notices" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gym_notices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "member_issues_gym_id_created_at_idx" ON "member_issues"("gym_id", "created_at");
CREATE INDEX "member_issue_notes_issue_id_created_at_idx" ON "member_issue_notes"("issue_id", "created_at");
CREATE INDEX "member_feedback_gym_id_created_at_idx" ON "member_feedback"("gym_id", "created_at");
CREATE INDEX "trainer_messages_gym_id_created_at_idx" ON "trainer_messages"("gym_id", "created_at");
CREATE INDEX "gym_notices_gym_id_created_at_idx" ON "gym_notices"("gym_id", "created_at");

ALTER TABLE "member_issues" ADD CONSTRAINT "member_issues_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_issues" ADD CONSTRAINT "member_issues_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_issue_notes" ADD CONSTRAINT "member_issue_notes_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "member_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_messages" ADD CONSTRAINT "trainer_messages_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_messages" ADD CONSTRAINT "trainer_messages_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gym_notices" ADD CONSTRAINT "gym_notices_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_issues" ADD CONSTRAINT "member_issues_shape" CHECK (
    "kind" IN ('complaint', 'request')
    AND char_length("subject") BETWEEN 1 AND 80
    AND char_length("body") BETWEEN 1 AND 1000
    AND "priority" IN ('low', 'normal', 'high')
    AND "status" IN ('open', 'in_progress', 'resolved', 'closed')
    AND ("resolution" IS NULL OR char_length("resolution") BETWEEN 1 AND 500)
);

ALTER TABLE "member_issue_notes" ADD CONSTRAINT "member_issue_notes_shape" CHECK (
    char_length("body") BETWEEN 1 AND 500
);

ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_shape" CHECK (
    "rating" BETWEEN 1 AND 5
    AND char_length("body") BETWEEN 1 AND 500
    AND "status" IN ('new', 'reviewed')
);

ALTER TABLE "trainer_messages" ADD CONSTRAINT "trainer_messages_shape" CHECK (
    char_length("body") BETWEEN 1 AND 500
    AND "delivery" = 'recorded'
    AND "sent" = false
);

ALTER TABLE "gym_notices" ADD CONSTRAINT "gym_notices_shape" CHECK (
    char_length("title") BETWEEN 1 AND 80
    AND char_length("body") BETWEEN 1 AND 500
);
