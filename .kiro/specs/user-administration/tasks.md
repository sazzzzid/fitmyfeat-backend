# Implementation Plan

## Tasks

- [x] 1. Store account access, sessions, and logins
  - Add the columns, `user_sessions`, `user_logins`, and the user audit actions.
  - _Requirements: 2, 3_

- [x] 2. Enforce disabled, locked, and revoked sessions at sign-in
  - Record login results. Put `sid` on new tokens. Reject disabled, locked, and revoked sessions. A successful password reset clears the lock and revokes sessions.
  - _Requirements: 2.4, 2.5, 3.1, 3.3_

- [x] 3. Add the owner administration routes
  - Create, list, edit, verify, activate, deactivate, lock, unlock, reset access, history, sessions, and organization mapping under `manage_users`.
  - _Requirements: 1, 2, 3_

- [x] 4. Test owner administration
  - Keep the existing user-list and role-assignment tests passing. E2E-test create, disable, lock, revoke, mapping, and a gym owner forbidden from the owner list.
  - _Requirements: 1, 2, 3_

- [x] BE-P0-01: rank and privilege check on role assignment and on every manage_users action against another account (`canAdministerRole`, `assertRoleAuthority`, `assertSuperAdminRemains`), with `test/e2e/role-escalation.e2e-spec.ts`.
