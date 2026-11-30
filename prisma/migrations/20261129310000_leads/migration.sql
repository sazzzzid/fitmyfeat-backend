CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'new',
    "lost_reason" TEXT,
    "assignee_id" UUID,
    "member_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lead_follow_ups" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "due_on" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_follow_ups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lead_trials" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "trial_on" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_trials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lead_events" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "leads_gym_id_created_at_idx" ON "leads"("gym_id", "created_at");
CREATE INDEX "lead_follow_ups_lead_id_due_on_idx" ON "lead_follow_ups"("lead_id", "due_on");
CREATE INDEX "lead_trials_lead_id_trial_on_idx" ON "lead_trials"("lead_id", "trial_on");
CREATE INDEX "lead_events_lead_id_created_at_idx" ON "lead_events"("lead_id", "created_at");

ALTER TABLE "leads" ADD CONSTRAINT "leads_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "leads" ADD CONSTRAINT "leads_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "leads" ADD CONSTRAINT "leads_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lead_follow_ups" ADD CONSTRAINT "lead_follow_ups_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leads" ADD CONSTRAINT "leads_shape" CHECK (
    char_length("full_name") BETWEEN 1 AND 80
    AND char_length("contact") BETWEEN 1 AND 80
    AND "source" IN ('manual', 'website', 'walk_in')
    AND "stage" IN ('new', 'contacted', 'trial', 'converted', 'lost')
    AND (
        ("stage" = 'lost' AND "lost_reason" IS NOT NULL AND char_length("lost_reason") BETWEEN 1 AND 200)
        OR ("stage" <> 'lost' AND "lost_reason" IS NULL)
    )
    AND ("stage" = 'converted' OR "member_id" IS NULL)
);

ALTER TABLE "lead_follow_ups" ADD CONSTRAINT "lead_follow_ups_shape" CHECK (
    char_length("note") BETWEEN 1 AND 200
    AND "status" IN ('pending', 'done')
);

ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_shape" CHECK (
    "status" IN ('scheduled', 'attended', 'missed', 'cancelled')
    AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200)
);

ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_shape" CHECK (
    "kind" IN ('created', 'stage', 'assignment', 'follow_up', 'trial', 'note')
    AND char_length("label") BETWEEN 1 AND 200
);
