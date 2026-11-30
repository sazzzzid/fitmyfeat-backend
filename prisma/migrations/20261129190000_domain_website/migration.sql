CREATE TABLE "platform_websites" (
  "id" TEXT NOT NULL,
  "apex_domain" TEXT,
  "site_name" TEXT NOT NULL DEFAULT 'FitMyFeat',
  "support_email" TEXT,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "platform_websites_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "website_templates" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "website_templates_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "gym_websites" (
  "gym_id" UUID NOT NULL,
  "subdomain" TEXT,
  "subdomain_active" BOOLEAN NOT NULL DEFAULT false,
  "custom_domain" TEXT,
  "verification_token" TEXT NOT NULL,
  "custom_verified_at" TIMESTAMPTZ(3),
  "custom_active" BOOLEAN NOT NULL DEFAULT false,
  "published" BOOLEAN NOT NULL DEFAULT false,
  "template_code" TEXT,
  CONSTRAINT "gym_websites_pkey" PRIMARY KEY ("gym_id")
);

CREATE UNIQUE INDEX "gym_websites_subdomain_key" ON "gym_websites"("subdomain");
CREATE UNIQUE INDEX "gym_websites_custom_domain_key" ON "gym_websites"("custom_domain");

ALTER TABLE "gym_websites"
  ADD CONSTRAINT "gym_websites_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "gym_websites"
  ADD CONSTRAINT "gym_websites_template_code_fkey"
  FOREIGN KEY ("template_code") REFERENCES "website_templates"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
