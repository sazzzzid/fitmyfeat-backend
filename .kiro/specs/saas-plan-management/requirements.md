# Requirements Document

## Introduction

This phase lets a Super_Admin administer SaaS plans and the feature entitlements of each gym. It records which package is assigned. It does not record a payment, refund, invoice, or settlement.

Owner trial start, plan request, and mark-paid stay as they are. Mark-paid still records a platform charge. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Plan packages

1. WHERE the caller has `manage_plans`, WHEN a plan is created or edited, THE Gym_Platform SHALL store its name, monthly catalog price, trial length, staff limit, member limit, branch limit, storage quota, and billing interval.
2. The billing interval SHALL be `monthly`, `quarterly`, or `yearly`. An omitted interval SHALL be stored as `monthly`.
3. Module eligibility SHALL be the feature flags `custom_domain`, `member_app`, `crm`, and `analytics`. A plan response SHALL also report those four as booleans.
4. A storage quota of `null` SHALL mean unlimited. The same rule SHALL keep applying to the three existing limits.
5. WHEN a plan has no subscription, THE Gym_Platform SHALL delete it. WHEN any subscription references it, THE Gym_Platform SHALL reject the delete.

### Requirement 2: Assignment without a charge

1. WHERE the caller has `manage_subscriptions`, WHEN a plan is assigned to an organization that has no subscription in effect, THE Gym_Platform SHALL copy the plan onto a new subscription and SHALL NOT create a platform charge.
2. WHEN `trial` is true, THE Gym_Platform SHALL start one trial for that gym using the plan's `trialDays`. A plan with no trial, or a gym that already used its trial, SHALL be rejected.
3. WHEN the assigned plan's catalog price is higher than the current subscription, THE change SHALL be reported as `upgrade`. WHEN it is lower, THE change SHALL be reported as `downgrade`. WHEN the prices are equal, THE change SHALL be reported as `switch`.
4. A change SHALL end the current subscription immediately, with no remaining-time credit and no platform charge, and SHALL start a new snapshot.
5. THE Gym_Platform SHALL reject assignment or change for an archived organization and for an inactive plan.

### Requirement 3: Status and history

1. Suspend SHALL apply only to a subscription that is in effect and SHALL store `suspended`. A suspended subscription SHALL NOT grant entitlements.
2. Resume SHALL return that subscription to `active` only while its period end is still in the future and no other subscription is in effect.
3. `expired` SHALL remain a reported status computed from the period end. It SHALL NOT be stored.
4. Subscription history SHALL list that gym's subscription rows, newest first, with the copied limits, interval, and module flags. It SHALL NOT include a charge or a payment.
