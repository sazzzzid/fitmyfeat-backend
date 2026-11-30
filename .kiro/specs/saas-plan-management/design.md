# Design

## Scope

Plans stay in `plans`. Subscriptions stay in `subscriptions`. Admin assignment is a new service in the subscriptions module. It does not call `FinanceService`.

Existing owner routes stay on `SubscriptionsService`. `markPaid` still writes a platform charge. Its new period uses the plan billing interval. Existing monthly plans stay one calendar month.

## Data

- `BillingInterval`: `monthly`, `quarterly`, `yearly`. Both `plans` and `subscriptions` store it. Existing rows default to `monthly`.
- `max_storage_bytes` on both tables. `null` is unlimited. It is copied into the subscription snapshot with the other limits and feature flags.
- `subscription_status` gains `suspended`. `expired` stays computed. The subscription state check treats `suspended` like `trialing` and `active`: the snapshot and period are required.
- Module eligibility stays inside `feature_flags` as `custom_domain`, `member_app`, `crm`, and `analytics`. The plan response adds a `features` object derived from those flags. Other flags remain allowed.

A quarterly period is three UTC calendar months. A yearly period is twelve. Trial length stays `trialDays` and does not use the billing interval.

## Routes

`manage_plans`:

- `POST /plans` and `PATCH /plans/:code` accept `billingInterval`, `maxStorageBytes`, and `features`.
- `DELETE /plans/:code` deletes a plan with zero subscriptions. A referenced plan returns 409 `Plan is in use`.

`manage_subscriptions`:

- `POST /organizations/:id/subscription` with `{ planCode, trial? }` creates the first in-effect row. 201.
- `POST /organizations/:id/subscription/change` with `{ planCode }` ends the current row and starts another. The body reports `upgrade`, `downgrade`, or `switch` from the catalog price.
- `POST /organizations/:id/subscription/suspend` and `POST /organizations/:id/subscription/resume`.
- `GET /organizations/:id/subscriptions` returns the gym's subscription rows.

An archived gym is rejected. A missing gym is 404 `Organization was not found`.

## Entitlements

`isInEffect` stays limited to `trialing` and `active` whose period end is after now. Suspended rows grant nothing, so member, staff, and branch checks see an empty entitlement. This phase does not add a domain, member app, CRM, or analytics product. It only stores whether the plan includes them.

## History

History is the subscription table for that gym. Plan edits still do not rewrite an existing snapshot. No audit-log constraint changes and no charge rows are added by these routes.
