# Design

`POST /membership-products` and `PATCH /membership-products/:id` accept optional `planInterval`, `benefits`, and `rules`. A named interval sets `durationDays` and rejects a different day count. The product response adds `planInterval`, `benefits`, and `rules`. Existing memberships keep the snapshot taken at assign, renew, or switch.

`POST /members/:id/membership/extend` accepts `{ days }` from 1 to 90. A frozen membership is rejected. An expired period restarts from now. No payment row is stored.

`POST /members/:id/membership/upgrade` and `POST /members/:id/membership/downgrade` take the same body as switch. The direction is compared with `membership.pricePaise`. The wrong direction returns `Membership change is not an upgrade` or `Membership change is not a downgrade`.

`POST /members/:id/membership/cancellation` stores `{ reason }` with status `requested`. `POST /membership-cancellations/:id/approve` sets the period end to now, clears a freeze, and marks the request approved. Reject marks it rejected and does not move the period. A second open request returns `Cancellation is already requested`.

`GET /memberships/expired` returns up to 100 expired memberships. `GET /memberships/cancellations` returns the newest 50. `GET /members/:id/membership/history` returns `{ plans, extensions, cancellations }`. Plan rows come from membership payments and include `pricePaise`.
