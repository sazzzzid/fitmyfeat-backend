# Design

## Reads

`GET /audit/logs` accepts `category` of `platform`, `organization`, `permission`, `tenant`, `subscription`, `support`, or `admin`. The default is `admin`, which is every audit row. An optional `gymId` narrows the rows. Each entry is the action, target, gym, actor email, detail, and time. Newest 50.

`platform` means `gymId` is null. `permission` is the role and permission-group actions. `tenant` is the organization status actions. Subscription and support rows are written by those modules.

`GET /audit/organizations/:id/activity` is the newest 50 audit rows for that gym and writes a data-access view. The paged route `GET /organizations/:id/history` is unchanged.

## Sign-ins and sessions

`GET /audit/logins` reads `user_logins` and can filter `result`. `GET /audit/users/:id/logins` is one account and writes a data-access view. Neither response has a password or hash.

`GET /audit/alerts` derives alerts. Five `invalid_credentials` rows for one user in 60 minutes become `repeated_failed_sign_in`. A `locked` or `disabled` row in 24 hours becomes `locked_sign_in` or `disabled_sign_in`.

`GET /audit/sessions` lists the newest 50 sessions with email and `revokedAt`. `POST /audit/sessions/:id/revoke` sets `revokedAt` and writes `session_revoked`. The existing user session routes stay.

## API and data access

`GET /audit/api-access` returns `{ scope: "process", entries }` from the in-memory ring of 30 completed requests. Entries are time, method, path, and status. The path has no query string. The ring resets when the process restarts.

`GET /audit/data-access` lists views recorded by this module. The resource is `organization` or `user`, and the action is `view`.

Invalid filters return `Audit values are not valid`. Reads require `view_dashboard`. Revocation requires `manage_users`.
