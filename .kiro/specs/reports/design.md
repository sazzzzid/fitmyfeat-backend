# Design

`GET /reports` uses member view access. The gym must be active, or the response is `Reports require an active gym`. The response is a snapshot at `generatedAt`. It has no date query and no payment amount.

`members` is `{ total, active, inactive, left }`. Active means the member has not left and the membership is in effect. Inactive means the member has not left and the membership is missing, frozen, or expired.

`membership.plans` is `{ productName, count }`. `productName` is null when a staying member has no membership. Left members are not in the distribution.

`attendance` is the current UTC month summary: `{ recorded: true, today, month: [{ day, present }] }`. `renewals` is `{ thisMonth, last30Days }` for payments whose action is `renew`. `leads` is `{ recorded: true, enquiries, conversions, conversionPercent }`.

`trainers.trainers` is `{ id, fullName, disabled, assignedMembers, presentDays }` for staff whose title is `trainer`. `classes` is `{ recorded: true, sessionCount, bookingCount, attendedCount }` for sessions in the current UTC month. Cancelled bookings are omitted.

`retention` is `{ total, retained, left, retentionPercent }`. Retained members have not left. The percent is rounded. An empty gym is 0.

`branches` is `{ branches: [{ id, name, members, activeMembers }], unassigned }`. Counts use members who have not left. `activity.events` is the newest 20 gym audit rows: `{ id, action, actorEmail, createdAt }`.

`GET /attendance/reports/daily`, `GET /attendance/reports/monthly`, `GET /leads/reports/conversion`, and `GET /classes/reports` stay unchanged. `GET /dashboard` stays unchanged.
