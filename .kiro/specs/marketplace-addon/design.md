# Design

Catalog: `marketplace_addon_catalog`, code `marketplace`.

Subscription rows: `marketplace_addon_subscriptions`. Source is `purchased`, `complimentary`, or `trial`. Status is `pending_payment`, `trialing`, `active`, `suspended`, or `revoked`. `expired` is computed from `current_period_end`.

`addonActive` is true only when the base subscription is in effect and either its snapshot includes `marketplace` or an add-on row is in effect.

Owner routes use `manage_gym_marketplace`. Admin routes use `manage_marketplace`. Amounts are whole paise. Periods use the existing UTC billing intervals. Trial length is whole days from 0 to 365.