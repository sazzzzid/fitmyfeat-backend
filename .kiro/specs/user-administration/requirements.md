# Requirements Document

## Introduction

This phase lets a Super_Admin with `manage_users` create gym owner accounts and administer those accounts. Public registration is unchanged. `GET /users` still returns only email and role. `PUT /users/role` still assigns a platform role and still rejects `Gym_Staff` and staff accounts.

The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Owner accounts

1. WHERE the caller has `manage_users`, WHEN an owner is created with a valid email and password, THE Gym_Platform SHALL store one `Gym_Owner` and SHALL NOT store a gym or return the password.
2. WHEN owners are requested, THE Gym_Platform SHALL return every `Gym_Owner`, including disabled and locked accounts, with the linked organization when one exists.
3. WHEN a `Gym_Owner` is edited, THE Gym_Platform SHALL store the display name and contact on that owner's profile.
4. Verification SHALL require a display name and contact. It SHALL set `verifiedAt` and SHALL NOT change the role.

### Requirement 2: Access and recovery

1. Deactivate SHALL set `disabledAt` and revoke open sessions. Activate SHALL clear `disabledAt`.
2. Lock SHALL set `lockedAt` and revoke open sessions. Unlock SHALL clear `lockedAt`.
3. THE Gym_Platform SHALL reject deactivate and lock of the signed-in account.
4. A disabled account SHALL NOT sign in. A locked account SHALL NOT sign in. An existing token for a disabled, locked, or revoked session SHALL be rejected.
5. Reset access SHALL start the existing password-reset email. A successful reset SHALL clear `lockedAt` and revoke open sessions.

### Requirement 3: History, sessions, and organization mapping

1. THE Gym_Platform SHALL record login results for a found account: success, invalid credentials, disabled, and locked. It SHALL NOT record the password.
2. THE Gym_Platform SHALL record account changes without a password or password hash.
3. Session list SHALL return open sessions for that user, with no token. Revoke SHALL make that session's token unusable.
4. Linking an organization SHALL require a `Gym_Owner` who has no gym and an organization that is not archived. The owner then has that one gym.

### Requirement 4: Role rank on account administration (BE-P0-01, added 2026-12-12)

1. `PUT /users/role` SHALL require the caller to administer both the target account's current role and the new role. Otherwise it SHALL return 403 `Role is above your rank`.
2. A caller SHALL NOT change their own role. The response SHALL be 403 `You cannot change your own role`.
3. Activate, deactivate, lock, unlock, reset access, verify, unverify, profile edit, session list, session revoke, revoke all sessions, `POST /audit/sessions/:id/revoke`, and organization linking SHALL require the caller to administer the target account's current role when the target is another account. Otherwise they SHALL return 403 `Role is above your rank`, change nothing, and write no audit row.
4. A caller administers a role when the caller is `Super_Admin`, or when all of these hold: the caller's rank is strictly greater, the role is not `Super_Admin`, and the role is not privileged unless the caller's role is privileged.
5. Demote, deactivate, and lock SHALL return 409 `At least one active Super_Admin is required` when the target is the last `Super_Admin` that is neither disabled nor locked. Concurrent changes SHALL NOT leave zero.
6. Every refusal in this requirement SHALL write a security log event and SHALL NOT write an audit row.
