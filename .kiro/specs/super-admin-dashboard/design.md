# Design

## Route

`GET /dashboard/operations` requires `view_dashboard`. `GET /dashboard` is unchanged and still returns exactly:

```json
{
  "userCount": 0,
  "setupInProgressCount": 0,
  "pendingCount": 0,
  "activeCount": 0
}
```

The operations body is:

```json
{
  "totalGyms": 0,
  "activeGyms": 0,
  "inactiveGyms": 0,
  "suspendedGyms": 0,
  "archivedGyms": 0,
  "newRegistrations": 0,
  "totalMembers": 0,
  "totalGymOwners": 0,
  "totalStaffUsers": 0,
  "subscriptionDistribution": {
    "none": 0,
    "plans": [{ "code": "basic", "gymCount": 0 }]
  },
  "featureUsage": {
    "members": 0,
    "staff": 0,
    "memberships": 0,
    "expenses": 0,
    "messages": 0,
    "subscriptions": 0
  },
  "storageUsage": { "bytes": 0, "fileCount": 0 },
  "apiUsage": {
    "scope": "process",
    "startedAt": "2026-11-29T00:00:00.000Z",
    "totalRequests": 0,
    "successCount": 0,
    "clientErrorCount": 0,
    "serverErrorCount": 0
  },
  "systemHealth": { "api": "up", "database": "up" },
  "errorMonitoring": {
    "recent": [
      {
        "occurredAt": "2026-11-29T00:00:00.000Z",
        "statusCode": 500,
        "method": "GET",
        "path": "/dashboard/operations"
      }
    ]
  },
  "recentActivities": [
    {
      "id": "uuid",
      "action": "staff.created",
      "targetType": "staff",
      "targetId": "uuid",
      "gymId": "uuid",
      "createdAt": "2026-11-29T00:00:00.000Z"
    }
  ]
}
```

`plans` is sorted by `code`. `recent` and `recentActivities` are newest first, at most 20. `errorMonitoring.recent` is empty when this process has recorded no status of 500 or above.

## Counts

All database counts run in one `RepeatableRead` transaction, in series. `SELECT 1` in that transaction is what makes `systemHealth.database` `up`. A failed read is the existing 500 `Unexpected error` and does not return a partial body.

`inactiveGyms`, `suspendedGyms`, and `archivedGyms` count those stored statuses. `totalGyms` is every Gym row. `newRegistrations` compares `submittedAt` with `now - 30 days`.

The in-effect subscription for a gym is chosen with the existing `isInEffect` and `pickCurrent` helpers. Expired, pending, and failed rows do not assign a plan. `none` is `totalGyms` minus the number of gyms that received a plan. Every plan code stored in `plans` is listed even when `gymCount` is 0.

Feature usage is `groupBy gymId` length for `members`, `staff_members`, `memberships`, `expenses`, `messages`, and `subscriptions`.

## Storage and process counters

`readLogoStorage` sums regular files in `uploads/gym-logos`. `ENOENT` returns zeros. Other filesystem errors propagate.

`ApiUsageMiddleware` listens for the response `finish` event and updates an in-memory counter. Status below 400 is a success. 400 to 499 is a client error. 500 and above is a server error and is also pushed onto a 20-item list. The stored path is `request.path` with no query string, cut at 256 characters. The counter module does not log and does not keep bodies, headers, or messages.

`scope` is the string `process` because the numbers belong to this process only.

## Recent activities

The read selects `id`, `action`, `targetType`, `targetId`, `gymId`, and `createdAt` from `audit_logs`, ordered by `createdAt` descending and `id` descending, limited to 20. `detail` and the actor email stay out.

## Files

- `src/common/telemetry/platform-telemetry.ts` holds the process counters.
- `src/common/telemetry/api-usage.middleware.ts` records completed responses.
- `src/app.module.ts` applies that middleware to every route.
- `src/modules/gyms/gym-logo.ts` gains `readLogoStorage`.
- `src/modules/dashboard/dashboard.service.ts` and `dashboard.controller.ts` gain the operations read.
- Tests: `src/modules/dashboard/dashboard.service.spec.ts`, `src/common/telemetry/platform-telemetry.spec.ts`, and `test/dashboard-operations.e2e-spec.ts`.

No migration. No new permission. No change to finance or gym status transitions.
