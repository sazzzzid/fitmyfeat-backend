ALTER TABLE "user_accounts"
  ADD COLUMN "password_reset_token_hash" TEXT,
  ADD COLUMN "password_reset_expires_at" TIMESTAMPTZ(3),
  ADD COLUMN "password_changed_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "user_accounts_password_reset_token_hash_key"
  ON "user_accounts"("password_reset_token_hash");
