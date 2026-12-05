# Design

Module: `src/modules/marketplace/`.

Product requests live in `marketplace_product_requests`. Images and notes are separate append-only rows. `productId` is set only by an explicit link. `duplicateOfId` is set when a request is closed as a duplicate.

Cancellations live in `marketplace_cancellations`. One refund row may belong to an approved cancellation. The refund screenshot is private. Approving a cancellation sets the reservation to `cancelled` and writes a stock-release movement. It does not delete payment rows.

Complaints live in `marketplace_complaints`. The assignee is the gym owner. Status changes that investigate, escalate, or resolve require `manage_marketplace`.

Owner routes use `manage_gym_marketplace`:

- `GET` and `POST /gym-marketplace/product-requests`
- `GET /gym-marketplace/product-requests/:requestId`
- `POST /gym-marketplace/product-requests/:requestId/status`
- `POST /gym-marketplace/product-requests/:requestId/notes`
- `POST /gym-marketplace/product-requests/:requestId/flag`
- `POST /gym-marketplace/product-requests/:requestId/images`
- `GET /gym-marketplace/product-requests/:requestId/images/:imageId`
- `POST /gym-marketplace/product-requests/:requestId/link-product`
- `POST /gym-marketplace/product-requests/:requestId/product`
- `GET` and `POST /gym-marketplace/cancellations`
- `POST /gym-marketplace/cancellations/:cancellationId/status`
- `POST /gym-marketplace/cancellations/:cancellationId/refund`
- `POST /gym-marketplace/cancellations/:cancellationId/refund-screenshot`
- `GET` and `POST /gym-marketplace/complaints`
- `POST /gym-marketplace/complaints/:complaintId/notes`
- `POST /gym-marketplace/complaints/:complaintId/images`

Platform routes use `manage_marketplace`:

- `GET /marketplace/complaints`
- `POST /marketplace/complaints/:complaintId/status`
- `POST /marketplace/complaints/:complaintId/notes`

Escalation is `escalatedAt` after 7 days in an open status. There is no scheduler and no outbound message.
