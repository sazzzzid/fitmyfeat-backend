-- BE-P0-02: sign-in lockout and shared rate-limit counters.
-- Expand-only (AI_RULES §108.3): the previous release ignores these columns and this table.

-- Consecutive failed sign-ins and a temporary lock. Separate from the admin lock (locked_at).
ALTER TABLE "user_accounts" ADD COLUMN "failed_sign_in_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "user_accounts" ADD COLUMN "locked_until" TIMESTAMPTZ(3);
ALTER TABLE "user_accounts" ADD CONSTRAINT "user_accounts_failed_sign_in_count_check"
  CHECK ("failed_sign_in_count" >= 0);

-- A sign-in refused while locked_until is in the future.
ALTER TYPE "login_result" ADD VALUE IF NOT EXISTS 'throttled';

-- Fixed-window counters keyed by purpose and subject (for example "auth:sign-in:ip:203.0.113.7").
CREATE TABLE "rate_limit_buckets" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key", "window_start")
);

CREATE INDEX "rate_limit_buckets_expires_at_idx" ON "rate_limit_buckets"("expires_at");
