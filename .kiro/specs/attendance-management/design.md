# Design

`GET /members/:id/attendance-code` returns `{ memberId, code }`. The code is `ffq_` plus 32 hex characters. It is created on the first read. `POST /attendance/qr` accepts `{ code }` and checks that member in. `POST /attendance/check-in` accepts `{ memberId }`. Both return the visit and status 201. A second open visit returns `Attendance is already recorded`.

Check-out is `POST /attendance/check-out` with `{ memberId }`. No open visit returns `Member is not checked in`.

A visit is `{ id, memberId, fullName, source, checkedInAt, checkedOutAt, note, correctedAt }`. `source` is `manual` or `qr`.

`GET /attendance` accepts optional `memberId` and `day`. `GET /attendance/reports/daily?day=YYYY-MM-DD` returns `{ day, present, stillIn, visits }`. `GET /attendance/reports/monthly?month=YYYY-MM` returns `{ month, visitCount, presentMembers, days }`. Days are UTC.

`PATCH /attendance/:id` accepts `checkedInAt`, `checkedOutAt`, and `note`. A check-out before check-in is `Attendance values are not valid`. The visit stores `correctedAt`.

`GET /attendance/alerts` returns `{ absent, openOvernight }`. Absent members have a membership in effect and no visit in the last 7 days.

`GET /gym/overview` attendance is `{ recorded: true, today, month: [{ day, present }] }` for the current UTC month through today.
