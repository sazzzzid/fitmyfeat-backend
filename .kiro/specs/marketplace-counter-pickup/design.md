# Design

Module: `src/modules/marketplace/`.

`marketplace_counter_payments` stores `advance` and `balance` rows. A reservation has one advance row. Balance rows are append-only. Methods are `cash`, `upi`, `card`, and `other`.

`marketplace_counter_adjustments` stores signed paise amounts. The balance due is `remainingPaise` plus the sum of adjustments. It cannot fall below zero or below the balance already recorded.

`marketplace_pickups` is one immutable row per reservation. It copies the member, membership status, collector, branch, product, and amounts. `finalPaise` is the advance plus the balance, and it equals the product total plus the adjustments.

Owner routes, `manage_gym_marketplace`:

- `GET /gym-marketplace/pickups?view=confirmed|awaiting|completed`
- `GET /gym-marketplace/pickups/search?reservationNumber=&member=`
- `GET /gym-marketplace/reservations/:reservationId/counter`
- `POST /gym-marketplace/reservations/:reservationId/balance-payments`
- `POST /gym-marketplace/reservations/:reservationId/balance-adjustment`
- `POST /gym-marketplace/reservations/:reservationId/unready`
- `POST /gym-marketplace/reservations/:reservationId/handover`
- `POST /gym-marketplace/reservations/:reservationId/fulfil`
- `GET /gym-marketplace/reservations/:reservationId/receipt`

`fulfil` uses the same handover rules as `handover`. Ready does not change stock. Unready returns `ready_for_pickup` to `payment_verified` and does not change stock. Handover is the stock decrease.
