# Tasks

- [x] Store a manual UPI submission with amount, optional UTR, paid time, payer UPI id, destination UPI id, comment, and optional screenshot.
- [x] Keep the screenshot private and limited to 5 MB JPG, PNG, or WebP.
- [x] Review a matching payment without approving it from the submission.
- [x] Approve only a credited bank result that matches the snapshotted advance and UPI id.
- [x] Keep a pending payment under review and reject a failed payment.
- [x] Send the wrong amount to mismatch review and the wrong UPI id to reconciliation.
- [x] Flag a repeated UTR or screenshot, and block a second approval of a successful UTR.
- [x] Allow corrected evidence after rejection while the reservation deadline is open.
- [x] Retry the same idempotency key without creating a second attempt.
- [x] Record a duplicate credit or a mistaken approval without deleting the approved row.
- [x] Escalate an unresolved review at the deadline without approving it or discarding the proof.
- [x] Audit approval, rejection, and escalation, and store internal notes separately.
