# Design

## Route

`GET /gym/overview` uses the same member view access as the member list. The caller is resolved to an owned gym or a staff gym. A gym that is not `active` returns `Gym overview requires an active gym`. A caller with no gym is rejected by the existing gym lookup.

The platform routes `GET /dashboard`, `GET /dashboard/operations`, and `GET /dashboard/activity` are unchanged.

## Counts

Active means the member has not left and the membership is in effect. Inactive means the member has not left and the membership is missing, frozen, or expired. Left members are counted separately.

New registrations use `createdAt` within 30 days and omit left members. Expiring uses the existing 7-day membership filter. Distribution uses the stored product name, with `null` for a member who has no membership.

Renewals count `membership_payments` whose action is `renew`. `thisMonth` uses the UTC month. No paise field is returned.

## Empty sections

Leads are stored enquiries. Open enquiries are stages other than `converted` and `lost`. `conversions` counts leads in stage `converted`. Upcoming classes are labels from active weekly slots over the next seven days, as defined in `.kiro/specs/class-sessions/`. Attendance counts come from stored visits, as defined in `.kiro/specs/attendance-management/`. Trainers are staff whose title is `trainer`. Notifications are the two derived counts. Recent activities are the newest 20 items from the gym audit log, member creation, and payment actions, without payment amounts.
