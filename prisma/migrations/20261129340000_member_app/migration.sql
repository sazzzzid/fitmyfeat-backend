CREATE TABLE "member_apps" (
    "gym_id" UUID NOT NULL,
    "app_name" TEXT,
    "primary_color" TEXT,
    "accent_color" TEXT,
    "workouts" BOOLEAN NOT NULL DEFAULT true,
    "diet" BOOLEAN NOT NULL DEFAULT true,
    "membership" BOOLEAN NOT NULL DEFAULT true,
    "attendance" BOOLEAN NOT NULL DEFAULT true,
    "announcements" BOOLEAN NOT NULL DEFAULT true,
    "communication" BOOLEAN NOT NULL DEFAULT true,
    "show_instructions" BOOLEAN NOT NULL DEFAULT true,
    "show_media" BOOLEAN NOT NULL DEFAULT true,
    "show_portions" BOOLEAN NOT NULL DEFAULT true,
    "show_price" BOOLEAN NOT NULL DEFAULT false,
    "show_benefits" BOOLEAN NOT NULL DEFAULT true,
    "show_expiry" BOOLEAN NOT NULL DEFAULT true,
    "qr_enabled" BOOLEAN NOT NULL DEFAULT true,
    "welcome_title" TEXT,
    "welcome_body" TEXT,
    "support_note" TEXT,
    CONSTRAINT "member_apps_pkey" PRIMARY KEY ("gym_id")
);

CREATE TABLE "member_app_access" (
    "member_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "app_enabled" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "member_app_access_pkey" PRIMARY KEY ("member_id")
);

CREATE TABLE "app_announcements" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "app_announcements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "app_notifications" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "app_notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "app_messages" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "app_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "app_announcements_gym_id_created_at_idx" ON "app_announcements"("gym_id", "created_at");
CREATE INDEX "app_notifications_gym_id_created_at_idx" ON "app_notifications"("gym_id", "created_at");
CREATE INDEX "app_messages_gym_id_created_at_idx" ON "app_messages"("gym_id", "created_at");

ALTER TABLE "member_apps" ADD CONSTRAINT "member_apps_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_app_access" ADD CONSTRAINT "member_app_access_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "app_announcements" ADD CONSTRAINT "app_announcements_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "app_notifications" ADD CONSTRAINT "app_notifications_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "app_messages" ADD CONSTRAINT "app_messages_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "app_messages" ADD CONSTRAINT "app_messages_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_apps" ADD CONSTRAINT "member_apps_shape" CHECK (
    ("app_name" IS NULL OR char_length("app_name") BETWEEN 1 AND 40)
    AND ("primary_color" IS NULL OR "primary_color" ~ '^#[0-9a-f]{6}$')
    AND ("accent_color" IS NULL OR "accent_color" ~ '^#[0-9a-f]{6}$')
    AND ("welcome_title" IS NULL OR char_length("welcome_title") BETWEEN 1 AND 80)
    AND ("welcome_body" IS NULL OR char_length("welcome_body") BETWEEN 1 AND 500)
    AND ("support_note" IS NULL OR char_length("support_note") BETWEEN 1 AND 200)
);

ALTER TABLE "app_announcements" ADD CONSTRAINT "app_announcements_shape" CHECK (
    char_length("title") BETWEEN 1 AND 80
    AND char_length("body") BETWEEN 1 AND 500
);

ALTER TABLE "app_notifications" ADD CONSTRAINT "app_notifications_shape" CHECK (
    char_length("title") BETWEEN 1 AND 80
    AND char_length("body") BETWEEN 1 AND 200
);

ALTER TABLE "app_messages" ADD CONSTRAINT "app_messages_shape" CHECK (
    char_length("body") BETWEEN 1 AND 500
);
