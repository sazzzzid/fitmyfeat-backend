CREATE TYPE "module_rollout" AS ENUM ('general', 'beta');
CREATE TYPE "module_exception_effect" AS ENUM ('allow', 'deny', 'beta');

CREATE TABLE "platform_modules" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT false,
  "rollout" "module_rollout" NOT NULL DEFAULT 'general',
  "sort_order" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_modules_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "plan_modules" (
  "plan_id" UUID NOT NULL,
  "module_code" TEXT NOT NULL,
  "usage_limit" INTEGER,
  CONSTRAINT "plan_modules_pkey" PRIMARY KEY ("plan_id", "module_code")
);

CREATE TABLE "organization_module_exceptions" (
  "gym_id" UUID NOT NULL,
  "module_code" TEXT NOT NULL,
  "effect" "module_exception_effect" NOT NULL,
  "limit_override" BOOLEAN NOT NULL DEFAULT false,
  "usage_limit" INTEGER,
  CONSTRAINT "organization_module_exceptions_pkey" PRIMARY KEY ("gym_id", "module_code")
);

ALTER TABLE "plan_modules"
  ADD CONSTRAINT "plan_modules_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "plan_modules"
  ADD CONSTRAINT "plan_modules_module_code_fkey"
  FOREIGN KEY ("module_code") REFERENCES "platform_modules"("code") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "organization_module_exceptions"
  ADD CONSTRAINT "organization_module_exceptions_gym_id_fkey"
  FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "organization_module_exceptions"
  ADD CONSTRAINT "organization_module_exceptions_module_code_fkey"
  FOREIGN KEY ("module_code") REFERENCES "platform_modules"("code") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "plan_modules" ADD CONSTRAINT "plan_modules_usage_limit_check" CHECK (
  "usage_limit" IS NULL OR "usage_limit" >= 0
);

ALTER TABLE "organization_module_exceptions" ADD CONSTRAINT "organization_module_exceptions_limit_check" CHECK (
  ("usage_limit" IS NULL OR "usage_limit" >= 0)
  AND ("limit_override" = true OR "usage_limit" IS NULL)
);
