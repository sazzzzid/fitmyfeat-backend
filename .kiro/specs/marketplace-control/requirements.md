# Marketplace control and permissions

The Super Admin decides which gyms may use the marketplace. A gym does not become eligible because a client says it is.

Marketplace access is allowed only when every condition below is true:

- The platform marketplace switch is enabled.
- That gym's marketplace permission is enabled.
- The gym's in-effect subscription snapshot includes the `marketplace` add-on flag.
- The gym status is `active`.
- The gym owner's product permission is granted.
- That gym's marketplace is not suspended.

The platform switch, the subscription add-on, and the gym permission are stored separately. They are not one flag.

Suspending a gym's marketplace blocks new marketplace activity even when the other conditions pass. Gym status `suspended` also blocks it, because the gym is not `active`.

Revoking the owner's product permission blocks product creation, product edits, and publishing. It does not by itself block a new reservation.

Disabling the platform, disabling one gym, an inactive add-on, a non-active gym, or a marketplace suspension stops new products, new publishes, and new reservations for the affected gyms. Existing products and reservations stay. An authorized gym owner can still mark an existing reservation paid, fulfil a paid reservation, or cancel an existing reservation.

Re-enabling updates the same gym marketplace row. It does not insert a second row.

Every permission change stores the actor, the time, and a reason. Two admins changing the same gym both leave a history row. The last committed state is kept.

Allowed product categories are a platform catalog. Deactivating a category does not delete products.

There is no payment gateway, no public checkout, and no deletion of a product or a reservation.