# Manual UPI payment verification

A member pays the reservation advance to the gym's UPI account. The gym owner checks that the credit arrived and then approves or rejects it. This phase does not add a payment gateway, and a screenshot is not treated as confirmation.

The submission stores the amount, the UTR when the member has one, the paid time, the payer UPI id, the destination UPI id, an optional comment, and an optional screenshot. The same idempotency key and the same details are one submission.

Approval requires the owner to record a credited bank result, an amount equal to the advance copied onto the reservation, the reservation's UPI id, and a UTR that is not already on another approved payment. A pending result stays under review. A failed result is rejected and is not approved. The wrong amount goes to mismatch review. The wrong destination UPI id, a second credit, or a mistaken approval opens a reconciliation case. Approved rows are not deleted.

A rejected payment can be submitted again while the reservation deadline is still open. An open review that is still unresolved at that deadline is marked escalated. The proof stays, and the payment is not marked successful.

Screenshots are JPG, PNG, or WebP, at most 5 MB. Only the gym owner permission and the platform marketplace permission can read them.
