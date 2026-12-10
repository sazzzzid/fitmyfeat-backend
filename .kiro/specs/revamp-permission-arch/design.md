# Gym Feature Permission Design

## Overview

Super Admin turns the ten gym-owner features on or off for one gym. Those settings live on the gym, not on the shared `Gym_Owner` role. Gym Owner staff flags stay as they are. Platform roles keep using `role_permissions`.

The requirements are `revamp-permission-arch.md` in this folder. This backend does not add a Super Admin UI. `GET /organizations` already lists and searches gyms for a caller with `review_gyms`.

No package is added. No new permission name is added. Subscription changes do not edit these rows.

## Catalog

`GYM_FEATURE_PERMISSIONS` in `src/common/constants/permissions.ts` is these names, in this order:

```text
create_gym
manage_owner_profile
manage_gym_setup
view_plans
manage_gym_subscription
manage_members
manage_staff
manage_gym_finance
manage_communications
manage_gym_marketplace
```

Platform permissions stay out of this list: `view_dashboard`, `manage_users`, `manage_roles`, `review_gyms`, `manage_plans`, `manage_subscriptions`, `manage_platform_finance`, and `manage_message_templates`. `manage_marketplace` stays platform-only. `manage_gym_marketplace` is the gym feature.

## Storage

One new Prisma model, `GymFeaturePermission`, mapped to `gym_feature_permissions`.

| Column | Prisma | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `gym_id` | `gymId` | FK to `gyms`, `ON DELETE RESTRICT` |
| `permission` | `permission` | One catalog name |
| `is_enabled` | `enabled` | Boolean |
| `created_by` | `createdBy` | Nullable FK to `user_accounts`, `ON DELETE RESTRICT` |
| `updated_by` | `updatedBy` | Nullable FK to `user_accounts`, `ON DELETE RESTRICT` |
| `created_at` | `createdAt` | `Timestamptz(3)`, default now |
| `updated_at` | `updatedAt` | `Timestamptz(3)`, updated on write |

Unique `(gym_id, permission)`. A new migration adds a `CHECK` that `permission` is one of the ten names. Do not edit an old migration. Gyms are not deleted, so the gym FK restricts rather than cascades.

`created_by` and `updated_by` are null on migration and on gym creation. A Super Admin update sets `updated_by` to that admin.

Audit uses the existing `audit_logs` table. There is no second audit table and no API that updates or deletes these audit rows.

| Audit field | Stored as |
| --- | --- |
| Gym | `gymId` |
| Actor | `actorUserId` |
| Action | `gym_feature_permission_changed` |
| Permission row | `targetType = gym_feature_permission`, `targetId` = the permission row id |
| Old and new | `detail.permission`, `detail.oldValue`, `detail.newValue` as booleans |

## Initialization

Every gym gets exactly one row per catalog name.

The enabled value is copied from the `Gym_Owner` role permission at the moment the row is inserted. A later edit to that role does not change rows already stored. A later edit to one gym does not change another gym or the role.

Insert the ten rows in the same transaction as the gym in both create paths:

- `GymsService` owner create
- `OrganizationsService` create

The migration backfill does the same for gyms that already exist. It inserts missing pairs only. It does not update `enabled` on a pair that already exists, and it does not write staff flags or `role_permissions`.

`PlatformSeedService.seed` runs the same missing-row insert after startup so a partial gym can be repaired without resetting saved values. The insert is one transaction per gym. A gym is not left with a new subset committed beside an older subset from a failed batch: the ten inserts for one gym commit together.

## Authorization

```text
session missing                         → 401 Authenticated_Session is required
platform caller                         → current role_permissions check
Gym_Owner with no gym                   → current role_permissions check
Gym_Owner with a gym, catalog permission → that gym's gym_feature_permissions row
Gym_Staff on a role-permission route    → 403 Permission is disabled
Gym_Staff on a member route             → gym manage_members, then the staff flag
```

`PermissionsGuard.allowPermission` keeps today's role read for every permission outside the catalog, and for every caller whose role is not `Gym_Owner` or `Gym_Staff`.

For `Gym_Owner`, resolve the gym by `ownerId`. No row means the owner has not created a gym yet, so `create_gym` and `manage_owner_profile` keep the role check. That is what lets the first gym be created before any gym permission rows exist. Once a gym exists, a catalog permission is allowed only when that gym's row exists and `enabled` is true. The `Gym_Owner` role row is not read for that decision.

For `Gym_Staff`, a route marked `@RequirePermission` with a catalog name stays forbidden. Staff do not gain owner routes because the gym feature is on.

`allowMemberAccess` changes only the staff branch, and only after the existing disabled-account check:

1. Disabled staff: 403 `Staff account is disabled`.
2. Load `manage_members` for `staff.gymId`. Missing or false: 403 `Permission is disabled`.
3. The requested flag (`view`, `create`, or `manage`) must be true. Otherwise 403 `Permission is disabled`.
4. A caller with no staff row still needs role permission `manage_members`, and if that caller is a `Gym_Owner` with a gym, the gym row is the check.

Gym status, the one-gym rule, setup locks, and resource ownership stay in the services. The guard does not replace them. A disabled feature fails in the guard with 403 `Permission is disabled` before those service errors. An enabled feature still returns the existing service error, including the setup lock and the second-gym conflict.

The guard reads the database on the request. Nothing is added to the JWT.

`GET /auth/me`:

- A platform role is unchanged: enabled role permissions only.
- A `Gym_Owner` with a gym gets catalog names enabled on that gym, plus any enabled role permission that is not in the catalog, in `PERMISSIONS` order.
- A `Gym_Owner` with no gym is unchanged.
- A `Gym_Staff` response keeps today's `permissions` array and `staff` object. No new key. The member-route guard is what enforces the gym feature.

## Admin API

Controller: `src/modules/gym-permissions/gym-permissions.controller.ts`.

The caller role must be `Super_Admin`. `review_gyms` is not enough, so `Platform_Admin` and a gym owner cannot call these routes. The check is the role name on the session, then 403 `Permission is disabled`.

| Route | Success | Notes |
| --- | --- | --- |
| `GET /admin/gyms/:gymId/permissions` | 200 | All ten, catalog order |
| `PATCH /admin/gyms/:gymId/permissions` | 200 | One permission |
| `GET /admin/gyms/:gymId/permissions/audit` | 200 | This gym only |

`GET` response:

```json
{
  "gymId": "uuid",
  "permissions": [
    { "permission": "manage_members", "enabled": true }
  ]
}
```

`PATCH` body:

```json
{ "permission": "manage_members", "enabled": false }
```

`enabled` must be a boolean. `permission` must be one of the ten names. The service updates that gym inside one transaction, sets `updatedBy`, and inserts the audit row only when `enabled` changes. The same value returns the current row and writes no audit row.

`PATCH` response:

```json
{
  "gymId": "uuid",
  "permission": "manage_members",
  "enabled": false
}
```

Audit response, newest `createdAt` then `id`:

```json
{
  "entries": [
    {
      "id": "uuid",
      "gymId": "uuid",
      "actorEmail": "admin@fitmyfeat.test",
      "action": "gym_feature_permission_changed",
      "permission": "manage_members",
      "oldValue": true,
      "newValue": false,
      "createdAt": "2026-11-29T00:00:00.000Z"
    }
  ]
}
```

Optional `limit` and `cursor` use the existing page helper. No `from` or `to` filter is added.

Errors:

| Case | Result |
| --- | --- |
| Missing session | 401 `Authenticated_Session is required` |
| Role is not `Super_Admin` | 403 `Permission is disabled` |
| `gymId` is not a gym | 404 `Gym was not found` |
| Permission name or `enabled` is invalid | 400 `Gym permission is not valid` |
| The gym does not have all ten rows | 409 `Gym permissions are not initialized` |

The body never selects a gym. `:gymId` is the only gym selector, and the service loads that gym before writing.

## What does not change

- Sign-in still returns `{ "accessToken" }` only.
- `GET /roles`, `POST /roles`, `PATCH /roles/permissions`, platform roles, and permission groups stay on `role_permissions`.
- Locked `Super_Admin` permissions stay locked.
- Staff templates, `GET /staff`, `POST /staff`, `PATCH /staff/:id`, disable, enable, and staff audit details stay. Template edits still do not rewrite stored staff flags. Titles still grant nothing.
- `PUT /users/role` still rejects `Gym_Staff` and a user who already has a staff row.
- `GET /audit-log` still serves platform and gym staff audit. The new history route is separate and does not include those rows.
- Module grants, plan limits, and gym status transitions are not this feature.
