# Design

`marketplace_products` can store `food_compliance`, `manufacturer`, `batch_number`, `fssai_license`, and `expiry_on`. `marketplace_seller_profiles.fssai_license` can satisfy the licence check. Existing products stay non-food.

`marketplace_reservations` copies `business_name`, `return_policy`, and `grievance_contact`.

`marketplace_complaints` stores `acknowledged_at`, `acknowledgement_due_at`, and `resolution_due_at`.

Reading a proof or a request image writes a `marketplace_changes` row. The file stays off `/uploads`.
