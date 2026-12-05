# Design

Module: `src/modules/marketplace/`.

## Stored facts

| Fact | Where it lives |
| --- | --- |
| Platform switch | one `marketplace_settings` row, id `platform` |
| Gym marketplace permission | `marketplace_gyms.permission_enabled` |
| Owner product permission | `marketplace_gyms.owner_permission_granted` |
| Marketplace suspension | `marketplace_gyms.suspended_at` and `suspension_reason` |
| Add-on | `marketplace` inside the in-effect subscription `feature_flags` snapshot |
| Gym status | existing `gyms.status` |
| History | `marketplace_changes` (actor, gym, action, reason, time) |
| Categories, products, reservations | their own tables |

No marketplace route accepts `gymId` or `ownerId` from the owner. The owner is the signed-in user. Admin routes take the gym id from the path.

`activityAllowed` is platform, gym permission, add-on, active gym, and not suspended.

`productManagementAllowed` is `activityAllowed` plus the owner product grant.

`accessAllowed` is `productManagementAllowed`. That is the required formula, plus "not suspended".

Fulfilment and cancellation do not use those flags. They require the owner of that gym and an existing reservation. Fulfilment is only from `paid`. Cancel is from `reserved` or `paid`. Nothing in this module deletes a product or a reservation.

A missing `marketplace_gyms` row means the gym permission is off, the owner grant is off, and the marketplace is not suspended. The first admin change inserts that row. Later changes update it.

## Permissions

`manage_marketplace` is enabled and locked on `Super_Admin`.

`manage_gym_marketplace` is enabled on `Gym_Owner` only. It is not locked. Staff do not receive either permission.

## Routes

Admin, `manage_marketplace`:

- `GET /marketplace/settings`
- `PUT /marketplace/settings`
- `GET /marketplace/gyms`
- `GET /marketplace/gyms/:gymId`
- `POST /marketplace/gyms/:gymId/enable`
- `POST /marketplace/gyms/:gymId/disable`
- `POST /marketplace/gyms/:gymId/grant-products`
- `POST /marketplace/gyms/:gymId/revoke-products`
- `POST /marketplace/gyms/:gymId/suspend`
- `POST /marketplace/gyms/:gymId/restore`
- `GET /marketplace/history`
- `GET /marketplace/categories`
- `POST /marketplace/categories`
- `PATCH /marketplace/categories/:categoryId`

Owner, `manage_gym_marketplace`:

- `GET /gym-marketplace`
- `GET /gym-marketplace/categories`
- `GET /gym-marketplace/products`
- `POST /gym-marketplace/products`
- `PATCH /gym-marketplace/products/:productId`
- `POST /gym-marketplace/products/:productId/publish`
- `GET /gym-marketplace/reservations`
- `POST /gym-marketplace/reservations`
- `POST /gym-marketplace/reservations/:reservationId/pay`
- `POST /gym-marketplace/reservations/:reservationId/fulfil`
- `POST /gym-marketplace/reservations/:reservationId/cancel`

Permission changes require a reason of 1 to 500 characters. A blocked mutation is 409. The owner read stays available when new activity is blocked, and it returns the failed conditions, the suspension reason, and paid reservations that still need fulfilment.