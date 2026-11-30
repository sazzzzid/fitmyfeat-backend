# Design: Inventory and equipment

Equipment is one row per asset. Categories are `cardio`, `strength`, `free_weights`, `machines`, `accessories`, and `other`. Statuses are `available`, `in_use`, `maintenance`, and `retired`. A retired asset cannot gain a new schedule or a completed service. A repair is still allowed.

Completing a schedule writes a repair for today in UTC and moves `nextDue` forward by `everyDays`. The default note is `Maintenance completed`.

Inventory items are consumables. `onHand` stays from 0 to 1,000,000. A stock change cannot cross either bound. A purchase adds its quantity and writes a `purchase` movement. It does not create an expense. `amountPaise` is stored on the purchase and an optional repair cost. Neither appears on the dashboard, overview, or reports.

Low stock means `onHand` is less than or equal to `reorderAt`. The alert route returns those items and sends nothing.

SKU is stored uppercase and is unique per gym. Several items may omit a SKU.
