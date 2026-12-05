# Design

Product status: `draft`, `pending_review`, `approved`, `published`, `paused`, `out_of_stock`, `archived`, `suspended`.

Prices are whole paise. Selling price is greater than 0. It cannot exceed the regular price unless `nonDiscounted` is true, in which case the two prices are equal.

Quantity decreases when a reservation is created and increases when that reservation is cancelled. Quantity 0 or `availability: false` blocks a new reservation.

Changing the name, brand, or description of a published product in a category that requires approval returns it to `pending_review`. Price and stock edits do not.

Initial categories are seeded once. Protein and nutrition, Supplements, and Other permitted fitness products require approval. The other four do not. Default claim phrases are `cures`, `miracle`, `guaranteed weight loss`, and `no side effects`. Admin can turn a phrase off.