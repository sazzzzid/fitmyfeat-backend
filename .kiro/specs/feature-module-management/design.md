# Design

## Scope

Modules live in `platform_modules`. Plan grants live in `plan_modules`. Organization exceptions live in `organization_module_exceptions`. Reads use the live plan of the subscription in effect, so a matrix change applies without rewriting subscription snapshots.

The four plan feature flags from §72 stay on the plan. This catalog does not copy them and does not change member, staff, or branch enforcement.

## Resolution

For one gym and one module:

1. An inactive module is not granted.
2. A `deny` exception is not granted.
3. A `beta` rollout is granted only by a `beta` or `allow` exception.
4. A `general` rollout is granted by an `allow` exception, or by a plan grant while a subscription is in effect.
5. The usage limit comes from the exception when it replaces the limit. Otherwise it comes from the plan grant. No grant and no replacement means unlimited only when an exception itself grants access.

`expired` and `suspended` subscriptions are not in effect, so their plan grants do not apply.

## Routes

All of these require `manage_plans`.

- `GET /modules` returns the catalog and every plan's enabled flag and usage limit.
- `PATCH /modules/:code` sets `isActive` and `rollout`.
- `PUT /modules/:code/plans/:planCode` sets `{ enabled, usageLimit? }`.
- `GET /organizations/:id/modules` returns the resolved grants.
- `PUT /organizations/:id/modules/:code` sets `{ effect, usageLimit? }`.
- `DELETE /organizations/:id/modules/:code` removes the exception.

Invalid bodies return 400 `Module values are not valid`. Unknown modules return 404 `Module was not found`.
