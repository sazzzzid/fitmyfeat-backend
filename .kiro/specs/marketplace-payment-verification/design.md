# Design

Module: `src/modules/marketplace/`.

Each submission is a `marketplace_payment_proofs` row. A missing screenshot leaves the file columns null. The file bytes stay under `storage/marketplace-payment-proofs`. UTR comparison uses an uppercase key. Only an approved row takes the unique UTR key. Screenshot identity is the SHA-256 of the bytes, and a repeat is flagged rather than deleted.

Reservation status `payment_mismatch` means the reported amount is not the snapshotted advance. `reconciliation_required` means the destination account is wrong, a second credit was recorded, or an approval was corrected. `payment_rejected` keeps the stock hold until the payment deadline so a corrected submission can reuse it. `payment_under_review`, `payment_mismatch`, and `reconciliation_required` keep the hold after the deadline.

`payment_escalated_at` is set once when one of those three statuses is still open at the deadline. Reading the owner queue or the platform queue records it. No message is sent.

Internal notes are append-only and are not copied into the general marketplace history reason.

Owner routes use `manage_gym_marketplace`. Platform routes use `manage_marketplace`:

- `POST /gym-marketplace/reservations/:reservationId/payment-proof`
- `GET /gym-marketplace/payment-verifications`
- `GET /gym-marketplace/reservations/:reservationId/verification`
- `POST /gym-marketplace/reservations/:reservationId/verify`
- `POST /gym-marketplace/reservations/:reservationId/pay`
- `POST /gym-marketplace/reservations/:reservationId/reject`
- `POST /gym-marketplace/reservations/:reservationId/reconciliation`
- `POST /gym-marketplace/reservations/:reservationId/payment-notes`
- `GET /marketplace/payment-verifications`
- `GET /marketplace/reservations/:reservationId/verification`
- `GET /marketplace/payment-proofs/:proofId`

`pay` and `verify` both require `bankStatus` of `credited`, `pending`, or `failed`. Neither route marks a payment successful from a screenshot alone.
