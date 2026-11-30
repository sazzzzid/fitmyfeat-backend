CREATE TABLE "platform_client_logs" (
  "id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "level" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "path" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_client_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_job_runs" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "started_at" TIMESTAMPTZ(3) NOT NULL,
  "finished_at" TIMESTAMPTZ(3) NOT NULL,
  "actor_user_id" UUID,
  CONSTRAINT "platform_job_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_backups" (
  "id" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "note" TEXT,
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_backups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_restores" (
  "id" UUID NOT NULL,
  "backup_id" UUID NOT NULL,
  "status" TEXT NOT NULL,
  "note" TEXT,
  "actor_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_restores_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_deployments" (
  "id" UUID NOT NULL,
  "environment_label" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "note" TEXT,
  "actor_user_id" UUID NOT NULL,
  "deployed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_deployments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_incidents" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMPTZ(3),
  CONSTRAINT "platform_incidents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "platform_client_logs_created_at_idx" ON "platform_client_logs"("created_at");
CREATE INDEX "platform_job_runs_code_finished_at_idx" ON "platform_job_runs"("code", "finished_at");
CREATE INDEX "platform_backups_created_at_idx" ON "platform_backups"("created_at");
CREATE INDEX "platform_restores_created_at_idx" ON "platform_restores"("created_at");
CREATE INDEX "platform_deployments_deployed_at_idx" ON "platform_deployments"("deployed_at");
CREATE INDEX "platform_incidents_opened_at_idx" ON "platform_incidents"("opened_at");

ALTER TABLE "platform_client_logs" ADD CONSTRAINT "platform_client_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_job_runs" ADD CONSTRAINT "platform_job_runs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_backups" ADD CONSTRAINT "platform_backups_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_restores" ADD CONSTRAINT "platform_restores_backup_id_fkey" FOREIGN KEY ("backup_id") REFERENCES "platform_backups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_restores" ADD CONSTRAINT "platform_restores_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_deployments" ADD CONSTRAINT "platform_deployments_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "platform_incidents" ADD CONSTRAINT "platform_incidents_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform_client_logs" ADD CONSTRAINT "platform_client_logs_shape_check" CHECK (
  "level" IN ('info', 'warn', 'error')
  AND char_length("message") BETWEEN 1 AND 300
  AND ("path" IS NULL OR char_length("path") BETWEEN 1 AND 256)
);

ALTER TABLE "platform_job_runs" ADD CONSTRAINT "platform_job_runs_shape_check" CHECK (
  "code" = 'daily_reminders'
  AND "status" IN ('succeeded', 'failed')
  AND "finished_at" >= "started_at"
);

ALTER TABLE "platform_backups" ADD CONSTRAINT "platform_backups_shape_check" CHECK (
  char_length(btrim("label")) BETWEEN 1 AND 80
  AND "status" IN ('recorded', 'verified', 'failed')
  AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200)
);

ALTER TABLE "platform_restores" ADD CONSTRAINT "platform_restores_shape_check" CHECK (
  "status" IN ('requested', 'rejected', 'completed')
  AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200)
);

ALTER TABLE "platform_deployments" ADD CONSTRAINT "platform_deployments_shape_check" CHECK (
  "environment_label" IN ('staging', 'production')
  AND "version" ~ '^[A-Za-z0-9._-]{1,40}$'
  AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200)
);

ALTER TABLE "platform_incidents" ADD CONSTRAINT "platform_incidents_shape_check" CHECK (
  char_length(btrim("title")) BETWEEN 1 AND 80
  AND "severity" IN ('info', 'minor', 'major')
  AND "status" IN ('open', 'resolved')
  AND char_length(btrim("summary")) BETWEEN 1 AND 500
  AND (
    ("status" = 'open' AND "resolved_at" IS NULL)
    OR ("status" = 'resolved' AND "resolved_at" IS NOT NULL)
  )
);
