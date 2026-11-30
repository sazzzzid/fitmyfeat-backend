# Design

## Tickets

`support_tickets` stores the gym, subject, body, priority, status, opener, and optional assignee. Notes live in `support_ticket_notes`. Every note response includes `internal: true`. There is no gym-owner reply route.

`POST /support/tickets/:id/assign` checks the assignee role. `supportAccess` or `platformAccess` qualifies. Otherwise the response is 409 `Assignee is not support staff`. The ticket status becomes `assigned`. `PATCH /support/tickets/:id` can change priority and can set status to `open`, `waiting`, `resolved`, or `closed`.

## Context

`GET /support/organizations/:id/history` reads the newest 20 `audit_logs` rows for the gym. It does not write a second history. `PUT /support/organizations/:id/onboarding` upserts one of the five steps. Missing steps are returned as `pending`.

## Content

Announcements, release notes, and articles are draft until published. Publishing an already published row keeps the first `publishedAt`. Notifications are rows in `platform_notices`. Creating one does not call Resend or an SMS provider. The response is `{ delivery: "recorded", sent: false }`.

Article codes match `^[a-z0-9-]{1,40}$`. Release versions match `^[A-Za-z0-9._-]{1,40}$`. Invalid bodies return `Support values are not valid`. All routes require `review_gyms`.
