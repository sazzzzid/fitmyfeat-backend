# Design

`marketplace_seller_profiles` is one row per gym. No row means `not_configured`. Stored statuses are `pending_setup`, `active`, and `disabled`.

Activation requires every profile field, a QR image, and a completed QR test. A QR whose readable text contains a different UPI id stays inactive unless the owner confirms the mismatch. Changing the UPI id, beneficiary, or payment instruction clears the test and leaves an active profile in `pending_setup`. Disabled stays disabled until activated again.

Each QR upload is a new private file under `storage/marketplace-qr`. A reservation copies the UPI id, beneficiary, instruction, and QR file name. Payment proofs go under `storage/marketplace-payment-proofs`.

If `authorized_owner_id` is not the gym's current owner, payment-profile writes require `authorize: true`.

UPI reservation creation is rejected unless the profile status is `active` and a QR file is stored. Other marketplace activity checks still apply.