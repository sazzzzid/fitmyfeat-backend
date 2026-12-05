# Design

No new tables and no new permissions.

`marketplace_settings` is the platform config. `marketplace_addon_catalog` and `marketplace_addon_subscriptions` are the add-on. `marketplace_gyms` plus the in-effect subscription snapshot is the entitlement.

`marketplace_seller_profiles` holds the seller profile and the UPI payment profile together. A reservation copies the UPI instructions.

`marketplace_products.variants` is the variant list. `marketplace_reservations` is one product line, with quantity, not a header plus item rows. Stock is `marketplace_products.quantity`, `marketplace_branch_stocks`, and `marketplace_stock_movements`.

`marketplace_payment_proofs` is the UPI submission. `marketplace_counter_payments` is the append-only ledger. `marketplace_pickups`, `marketplace_product_requests`, `marketplace_complaints`, `marketplace_refunds`, and `marketplace_changes` are the remaining proposed records.

Permissions stay `manage_marketplace` and `manage_gym_marketplace`.
