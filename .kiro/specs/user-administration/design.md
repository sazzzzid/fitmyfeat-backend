# Design

`manage_users` protects every new route. `GET /users` and `PUT /users/role` stay in place.

```text
POST   /users/owners
GET    /users/owners
GET    /users/:id
PATCH  /users/:id
POST   /users/:id/activate
POST   /users/:id/deactivate
POST   /users/:id/lock
POST   /users/:id/unlock
POST   /users/:id/reset-access
POST   /users/:id/verify
POST   /users/:id/unverify
GET    /users/:id/logins
GET    /users/:id/history
GET    /users/:id/sessions
POST   /users/:id/sessions/revoke-all
POST   /users/:id/sessions/:sessionId/revoke
POST   /users/:id/organization
```

Sign-in still returns `{ "accessToken" }`. The token payload gains `sid`. A token without `sid` remains acceptable. A token with `sid` requires that session to be open, and the account must not be disabled or locked.

Password reset clears `locked_at` and revokes open sessions in addition to the existing hash replacement.

New tables: `user_sessions`, `user_logins`. New account columns: `disabled_at`, `locked_at`, `verified_at`. Audit target type `user` is allowed only when `gym_id` is null.
