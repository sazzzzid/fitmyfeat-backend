# Design

Module: `src/modules/marketplace/`.

`marketplace_changes` gains optional `entity_type`, `entity_id`, `old_value`, and `new_value`. Existing rows stay valid. A missing entity type is derived from the action when the audit is read.

`marketplace_notifications` stores one unread row per gym, audience, kind, and entity. Audiences are `owner` and `super_admin`.

Owner routes, `manage_gym_marketplace`:

- `GET /gym-marketplace/reports`
- `GET /gym-marketplace/audit`
- `GET /gym-marketplace/notifications`
- `POST /gym-marketplace/notifications/:notificationId/read`

Platform routes, `manage_marketplace`:

- `GET /marketplace/reports`
- `GET /marketplace/audit`
- `GET /marketplace/notifications`
- `POST /marketplace/notifications/:notificationId/read`

No route in this phase is public. The future member app reuses these authenticated contracts until a member account exists.
