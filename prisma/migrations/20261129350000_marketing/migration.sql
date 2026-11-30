CREATE TABLE "marketing_settings" (
    "gym_id" UUID NOT NULL,
    "whatsapp_enabled" BOOLEAN NOT NULL DEFAULT false,
    "sms_enabled" BOOLEAN NOT NULL DEFAULT false,
    "email_enabled" BOOLEAN NOT NULL DEFAULT false,
    "referral_enabled" BOOLEAN NOT NULL DEFAULT false,
    "referral_points" INTEGER NOT NULL DEFAULT 0,
    "renewal_enabled" BOOLEAN NOT NULL DEFAULT false,
    "renewal_days" INTEGER NOT NULL DEFAULT 7,
    "renewal_channel" TEXT NOT NULL DEFAULT 'email',
    "renewal_body" TEXT,
    "birthday_enabled" BOOLEAN NOT NULL DEFAULT false,
    "birthday_channel" TEXT NOT NULL DEFAULT 'email',
    "birthday_body" TEXT,
    CONSTRAINT "marketing_settings_pkey" PRIMARY KEY ("gym_id")
);

CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "percent_off" INTEGER NOT NULL,
    "starts_on" DATE,
    "ends_on" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "coupons" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "percent_off" INTEGER NOT NULL,
    "max_uses" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "coupon_redemptions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "coupon_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "referrals" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "referrer_id" UUID NOT NULL,
    "referred_name" TEXT NOT NULL,
    "referred_contact" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_birthdays" (
    "member_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "month" INTEGER NOT NULL,
    "day" INTEGER NOT NULL,
    CONSTRAINT "member_birthdays_pkey" PRIMARY KEY ("member_id")
);

CREATE TABLE "loyalty_accounts" (
    "member_id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("member_id")
);

CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "challenges" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "challenge_entries" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "challenge_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rewards" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "points_cost" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "rewards_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reward_grants" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "reward_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reward_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupons_gym_id_code_key" ON "coupons"("gym_id", "code");
CREATE UNIQUE INDEX "challenge_entries_challenge_id_member_id_key" ON "challenge_entries"("challenge_id", "member_id");
CREATE INDEX "promotions_gym_id_idx" ON "promotions"("gym_id");
CREATE INDEX "referrals_gym_id_created_at_idx" ON "referrals"("gym_id", "created_at");
CREATE INDEX "campaigns_gym_id_created_at_idx" ON "campaigns"("gym_id", "created_at");
CREATE INDEX "challenges_gym_id_idx" ON "challenges"("gym_id");
CREATE INDEX "rewards_gym_id_idx" ON "rewards"("gym_id");

ALTER TABLE "marketing_settings" ADD CONSTRAINT "marketing_settings_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_birthdays" ADD CONSTRAINT "member_birthdays_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reward_grants" ADD CONSTRAINT "reward_grants_reward_id_fkey" FOREIGN KEY ("reward_id") REFERENCES "rewards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reward_grants" ADD CONSTRAINT "reward_grants_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "marketing_settings" ADD CONSTRAINT "marketing_settings_shape" CHECK (
    "referral_points" BETWEEN 0 AND 10000
    AND "renewal_days" BETWEEN 1 AND 30
    AND "renewal_channel" IN ('whatsapp', 'sms', 'email')
    AND "birthday_channel" IN ('whatsapp', 'sms', 'email')
    AND ("renewal_body" IS NULL OR char_length("renewal_body") BETWEEN 1 AND 500)
    AND ("birthday_body" IS NULL OR char_length("birthday_body") BETWEEN 1 AND 500)
);

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND ("description" IS NULL OR char_length("description") BETWEEN 1 AND 300)
    AND "percent_off" BETWEEN 1 AND 100
    AND ("starts_on" IS NULL OR "ends_on" IS NULL OR "ends_on" >= "starts_on")
);

ALTER TABLE "coupons" ADD CONSTRAINT "coupons_shape" CHECK (
    "code" ~ '^[A-Z0-9]{3,20}$'
    AND "percent_off" BETWEEN 1 AND 100
    AND ("max_uses" IS NULL OR "max_uses" BETWEEN 1 AND 10000)
);

ALTER TABLE "referrals" ADD CONSTRAINT "referrals_shape" CHECK (
    char_length("referred_name") BETWEEN 1 AND 80
    AND char_length("referred_contact") BETWEEN 1 AND 80
    AND "status" IN ('pending', 'converted')
);

ALTER TABLE "member_birthdays" ADD CONSTRAINT "member_birthdays_shape" CHECK (
    "month" BETWEEN 1 AND 12 AND "day" BETWEEN 1 AND 31
);

ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_shape" CHECK ("points" BETWEEN 0 AND 1000000);

ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_shape" CHECK (
    "kind" IN ('lead', 'member', 'renewal', 'birthday')
    AND char_length("name") BETWEEN 1 AND 80
    AND "channel" IN ('whatsapp', 'sms', 'email')
    AND char_length("body") BETWEEN 1 AND 500
    AND "recipient_count" >= 0
);

ALTER TABLE "challenges" ADD CONSTRAINT "challenges_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80
    AND char_length("goal") BETWEEN 1 AND 200
    AND "ends_on" >= "starts_on"
);

ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_shape" CHECK ("progress" BETWEEN 0 AND 100000);

ALTER TABLE "rewards" ADD CONSTRAINT "rewards_shape" CHECK (
    char_length("name") BETWEEN 1 AND 80 AND "points_cost" BETWEEN 1 AND 100000
);
