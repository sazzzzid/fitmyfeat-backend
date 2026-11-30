# Design

## Snapshot

`GET /operations/monitoring` reads the current process. API usage and backend exceptions come from the existing in-memory telemetry. Server numbers come from `os` and `process.memoryUsage`. The database check is `SELECT 1` plus `pg_stat_activity` for the current database. A failed activity query leaves `connections` null. A failed `SELECT 1` returns status `down`.

Redis is `not_configured` when `REDIS_URL` is absent and `not_checked` when it is present. The API does not open a Redis connection. The queue report is a fixed `{ driver: 'none', status: 'not_configured', waiting: 0, active: 0, failed: 0 }`.

Storage reuses the local gym-logo directory count. `maxUploadBytes` comes from platform settings when that row exists.

## Records

Frontend logs, job runs, backups, restores, deployments, and incidents are their own tables. The daily reminder scheduler writes a `daily_reminders` run of `succeeded` or `failed` after each attempt. A missing job table does not fail the reminder job.

`POST /operations/restores` requires `confirmation: "RESTORE"`. `POST /operations/restores/:id/complete` and `.../reject` change the row only. `executed` is always false. `POST /operations/deployments` stores the version and returns `deployed: false`.

`GET /operations/environment` returns the stored `environmentLabel` and `runtimeEnvironment` from `NODE_ENV`. `GET /operations/security` reads `user_logins` for the last 24 hours.

Invalid bodies return `Operations values are not valid`.
