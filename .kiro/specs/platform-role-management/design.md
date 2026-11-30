# Design

## Scope

Platform roles are rows in `roles`. The existing `GET /roles` and `PATCH /roles/permissions` responses stay the same. New administration uses `platform-roles` and `permission-groups`.

Ranks are integers from 0 through 100. Super Admin is 100. Gym Owner is 10. Gym Staff is 0. Seeded platform roles sit between them. A parent must have a greater rank.

Privileged permissions are `manage_roles` and `manage_platform_finance`. The existing Super Admin locks still reject disabling those permissions, and the other locked Super Admin permissions, on `Super_Admin`.

## Routes

All require `manage_roles`.

- `GET /platform-roles`
- `POST /platform-roles`
- `PATCH /platform-roles/:name`
- `DELETE /platform-roles/:name`
- `PUT /platform-roles/:name/permissions` with `{ permission, state }`
- `POST /platform-roles/:name/groups/:code`
- `GET /permission-groups`
- `PUT /permission-groups/:code` with `{ permissions }`
- `GET /platform-roles/audit`

Audit target types are `role` and `permission_group`, with no gym id.
