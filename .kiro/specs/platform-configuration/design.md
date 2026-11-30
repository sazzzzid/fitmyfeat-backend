# Design

## Record

`platform_settings` has a fixed id `platform`. Defaults match a production FitMyFeat install: registration open, a 60 minute session, OTP off, email and SMS providers `none`, local upload cap 2 MiB, API version `v1`, rate limit 0, maintenance off, locale `en`, time zone `Asia/Kolkata`, and color `#111827`.

`environmentLabel` is `staging` or `production`. It does not change `NODE_ENV`. `runtimeEnvironment` is read from the process. `emailSecretConfigured` is true only when `RESEND_API_KEY` is present. `accessTokenMinutes` is the existing one-hour JWT lifetime.

## API

`GET /platform-settings` returns the stored row, or the defaults when no row exists. `PATCH /platform-settings` accepts any subset of the writable fields and upserts the row. Both require `manage_roles`. Validation returns `Platform settings are not valid`.

Writable choices are email provider `none|resend`, SMS provider `none|msg91`, locale `en|hi`, and a color `#rrggbb`. The time zone must be accepted by `Intl.DateTimeFormat`.

## Enforcement

`PlatformPolicyGuard` runs after authentication and permissions. A missing table or a failed read leaves the request through. Maintenance returns 503 with the stored message, except for `GET /health`, `POST /auth/sign-in`, and a user whose role is `Super_Admin`. Registration checks `allowRegistration` and returns 403 `Registration is closed`. JWT validation, when the token has `sid` and a row exists, rejects a session older than `sessionMinutes`. A positive `rateLimitPerMinute` counts requests per IP in memory and returns 429 `Rate limit exceeded`.

OTP, SMS, the email provider, the storage driver, and the API version are stored. They do not send messages, move files, or change the upload route.
