ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_state_check";

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_state_check" CHECK (
  "feature_flags" IS NOT NULL
  AND (
    (
      "status" IN ('pending_payment', 'failed')
      AND "current_period_start" IS NULL
      AND "current_period_end" IS NULL
      AND "plan_name" IS NULL
      AND "price_monthly_paise" IS NULL
    )
    OR (
      "status" IN ('trialing', 'active', 'suspended')
      AND "current_period_start" IS NOT NULL
      AND "current_period_end" IS NOT NULL
      AND "current_period_end" >= "current_period_start"
      AND "plan_name" IS NOT NULL
      AND "price_monthly_paise" IS NOT NULL
    )
  )
);
