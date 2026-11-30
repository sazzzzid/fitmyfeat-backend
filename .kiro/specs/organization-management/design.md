# Design

All organization routes require `review_gyms`.

```text
GET    /organizations
POST   /organizations
GET    /organizations/:id
PATCH  /organizations/:id
PUT    /organizations/:id/owner
POST   /organizations/:id/activate
POST   /organizations/:id/deactivate
POST   /organizations/:id/suspend
POST   /organizations/:id/restore
POST   /organizations/:id/archive
POST   /organizations/:id/verify
POST   /organizations/:id/unverify
GET    /organizations/:id/history
GET    /organizations/:id/branches
```

Create body is `ownerEmail`, `gymName`, `address`, `contact`, `timing`, and the optional profile fields. The gym starts at `setup_in_progress`. The owner account must already exist.

List query is `q`, `status`, `verified` (`true` or `false`), `limit`, and `cursor`. The default list omits `archived`.

Status changes are one `updateMany` guarded by the current status, plus one `organization_*` audit row in the same transaction. The audit detail stores the status change or the edited field names. It does not store a password.

`GET /organizations/:id/branches` returns `{ "branches": [], "maxBranches": number | null }` when the gym has no branches. `maxBranches` comes from the in-effect subscription snapshot. Stored branches from gym configuration are returned in `branches`.

`inactiveGyms`, `suspendedGyms`, and `archivedGyms` on `GET /dashboard/operations` count those stored statuses. `GET /dashboard` is unchanged.

Gym columns added: `verifiedAt`, `archivedAt`. Enum values added: `inactive`, `suspended`, `archived`.
