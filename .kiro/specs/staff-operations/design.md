# Design

`GET /staff/trainers`, `GET /staff/reception`, and `GET /staff/managers` return `{ staff }`. Each person includes the existing staff fields plus `phone` and `bio`. `disabled` remains the active or inactive flag. Disable and enable stay on `POST /staff/:id/disable` and `POST /staff/:id/enable`.

`PATCH /staff/:id/profile` accepts `phone` and `bio`. Either may be null. `GET /staff/:id/profile` also returns `shifts`, the newest 14 attendance rows, the newest 10 leave rows, and `members` assigned to that trainer.

`PUT /members/:id/trainer` accepts `{ staffId }` and replaces the member's trainer. A non-trainer receives `Staff is not a trainer`. `DELETE /members/:id/trainer` returns `{ deleted: true }`.

`PUT /staff/:id/shifts` replaces the week with `{ shifts: [{ weekday, starts, ends }] }`. `POST /staff/:id/attendance` accepts `{ day, status }` and upserts that date. `GET /staff/attendance?day=YYYY-MM-DD` lists the marks for that date.

`POST /staff/:id/leave` accepts `{ startsOn, endsOn, reason }` and starts as `requested`. Approve and reject are `POST /staff-leave/:id/approve` and `POST /staff-leave/:id/reject`. Overlap returns `Leave overlaps an existing request`.

All of these routes require `manage_staff`. A bad value is `Staff values are not valid`.
