# Tasks

Source: `revamp-permission-arch.md` and `design.md` in this folder. Do not add a permission name, a staff flag, a billing change, or a frontend.

- [x] 1. Add `gym_feature_permissions`
  - Add `GymFeaturePermission` and the gym relation from the design. Generate a new migration with the unique pair, the restrict foreign keys, and the catalog `CHECK`. Do not edit an older migration.
  - Backfill missing pairs from the current `Gym_Owner` role flags. Do not update an existing pair. Do not write staff flags or `role_permissions`.
  - Add the same missing-row insert to `PlatformSeedService.seed`, one transaction per gym.

- [x] 2. Initialize a new gym
  - In the owner gym create transaction and the organization create transaction, insert all ten rows before commit. Copy `Gym_Owner` enabled states. Leave `createdBy` and `updatedBy` null.
  - A failed create leaves no gym and no permission rows.

- [x] 3. Enforce the gym row on the next request
  - Add `GYM_FEATURE_PERMISSIONS` in catalog order.
  - In `PermissionsGuard`, apply the design branch for a `Gym_Owner` with a gym, a `Gym_Owner` with no gym, a platform caller, and a `Gym_Staff` caller on a `@RequirePermission` route.
  - In the staff branch of `allowMemberAccess`, reject a disabled staff account first, then require that gym's `manage_members` row, then the requested flag.
  - Do not put the result in the JWT.

- [x] 4. Return the owner's effective permissions
  - Change `GET /auth/me` only for a `Gym_Owner` who has a gym: catalog names enabled on that gym, plus enabled role permissions that are not in the catalog, in `PERMISSIONS` order.
  - Leave platform users, an owner with no gym, and the staff `permissions` and `staff` objects unchanged.

- [x] 5. Add the Super Admin routes
  - Add `src/modules/gym-permissions/` and import it from `AppModule`.
  - `GET /admin/gyms/:gymId/permissions` returns all ten in catalog order.
  - `PATCH /admin/gyms/:gymId/permissions` updates one row and sets `updatedBy`.
  - `GET /admin/gyms/:gymId/permissions/audit` returns only that gym's `gym_feature_permission` rows, newest first, with actor email and old and new values.
  - Only `Super_Admin` may call them. Write the audit row in the same transaction as the update, and only when the boolean changes.
  - Use the design errors: 400 `Gym permission is not valid`, 404 `Gym was not found`, 409 `Gym permissions are not initialized`, 403 `Permission is disabled`.

- [x] 6. Prove isolation and the preserved paths
  - Gym A disabled does not change Gym B, the `Gym_Owner` role row, or a staff flag.
  - A gym owner and a staff member cannot call the admin routes. A platform role other than `Super_Admin` cannot call them.
  - A staff member with `view` still gets 403 on member list when that gym's `manage_members` is off, and still gets 403 when the feature is on but the flag is off.
  - An owner with no gym can still create the first gym when the role allows `create_gym`.
  - With the feature on, setup lock and second-gym conflict keep their current error text.
  - `GET /roles`, platform-role routes, staff template routes, and sign-in stay as they are.
  - Run `pnpm exec prisma validate`, `pnpm test`, and the new e2e coverage against the local test database, not `.env` `DATABASE_URL`.
