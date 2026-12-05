# Marketplace launch checklist

The user supplied 30 edge cases and the production acceptance list on 2026-07-09. This file maps them onto the marketplace already built in §§96–106. It does not add a member API, a staff marketplace permission, a pickup deadline, or a legal sign-off.

## Edge cases

| # | Checklist result | Locked behavior |
| --- | --- | --- |
| 1 | No new marketplace transactions | Platform switch off sets `activityAllowed` and `productManagementAllowed` false for every gym. Existing rows stay. |
| 2 | Only that gym is blocked | Gym permission off blocks that gym's facts. Another gym's facts stay open. A proof from gym A is not readable as gym B. |
| 3 | New reservation blocked | An add-on whose period end is in the past is not in effect. `addonActive: false` blocks new activity. |
| 4 | Product management blocked | Owner product grant off blocks product management only. New reservations stay allowed. |
| 5 | Existing reservation preserved | Products are not deleted. A `payment_verified` hold does not depend on the product still being published. |
| 6 | New reservation blocked | Available units are stock on hand minus reserved units. Zero available blocks a new reservation. |
| 7 | Only one request succeeds | After one unit is reserved, available units are 0. The product row is locked for that check. |
| 8 | Idempotency prevents duplicate | The same reservation idempotency key and the same payment idempotency key return the original row. A different body with the same key is rejected. |
| 9 | Original price retained | `reservationAmounts` of a later price does not change the amount object already copied. |
| 10 | Existing payment instructions retained | UPI id and payment instruction copied onto the reservation are not the live seller profile. |
| 11 | Manual verification required | A matching submission becomes `payment_under_review`. `bankStatus: "pending"` does not approve. |
| 12 | Duplicate flagged | A UTR already approved elsewhere is refused with `UTR is already used by another successful payment`. |
| 13 | Manual mismatch resolution | A different amount becomes `payment_mismatch` and cannot be approved as credited. |
| 14 | No duplicate successful payment | A second submission during an open review is rejected. The same idempotency key is one attempt. |
| 15 | Pending review and escalation | An open review at the payment deadline is escalated once and is not approved. |
| 16 | Refund workflow created | Approving a cancellation request creates a refund row when money was received. The row starts at `requested`. Immediate `POST /reservations/:id/cancel` cancels and releases the hold. It does not create that refund row. |
| 17 | Apply disclosed cancellation policy | The return policy is text copied onto the reservation. The owner records the cancellation and refund. The text is not executed as a rules engine. |
| 18 | Pickup expiry and resolution workflow | Not implemented. §102.2: a verified or ready reservation does not expire. The 30-minute hold applies only before payment confirmation. |
| 19 | Complaint and refund/return workflow | `damaged_product` and `product_damaged` are stored categories. A refund is not `refunded` without the confirmed transfer path. |
| 20 | Upload rejected | A file that is not a real JPG, PNG, or WebP is not accepted. A request accepts at most 3 images. |
| 21 | Duplicate warning | The same member and normalized product name is a warning. The second request is still stored. |
| 22 | Product immediately suspended | Recall is Super Admin suspend, which sets `suspended`. That status cannot receive a new reservation. Existing holds remain. There is no separate recalled status. |
| 23 | Existing transaction history retained | Marketplace suspension blocks new activity and keeps `suspensionReason`. It does not delete reservations, payments, or audit rows. |
| 24 | Other authorized staff can fulfil existing orders | Not implemented. `Gym_Staff` has neither marketplace permission. A disabled owner cannot authenticate. Existing rows remain for a later owner session. Staff do not fulfil marketplace orders. |
| 25 | Request rejected | A caller without `manage_gym_marketplace` is forbidden. Staff do not receive that permission from the seed. |
| 26 | Must not be considered refunded | `refunded` requires `confirmTransfer: true`, a time, a method, and a UPI reference when the method is `upi`. |
| 27 | Duplicate handover prevented | Handover requires `confirm: true`. A second handover is `Reservation was already picked up` and does not decrease stock again. |
| 28 | Reconciliation case created | Not implemented for a late hold. A submission after the payment deadline expires the reservation, releases the hold, stores no proof, and opens no reconciliation case. Money that arrives after expiry is handled outside this route. |
| 29 | Previous reservation snapshot retained | Same rule as 10. Editing the seller profile does not change reservations already stored. |
| 30 | Access denied without authorization | Proofs are stored under `storage/marketplace-payment-proofs`, not `uploads`. A proof id for another gym is not found. |

## Acceptance list

These are true of the current API: Super Admin platform and gym controls, the add-on, seller profile and UPI QR, product management and moderation, inventory, reservations, advance calculation, private payment screenshots, UTR checks, manual verification, reservation confirmation, pickup and balance payment, product requests, recorded cancellations and refunds, complaints, audit history, and gym isolation.

These are not true, and this checklist does not make them true:

- There is no member-facing API. The gym owner records member actions. A member account is still out of scope.
- Legal and compliance launch gates are not cleared. §106 is an engineering control, not an FSSAI licence or a tax opinion.
