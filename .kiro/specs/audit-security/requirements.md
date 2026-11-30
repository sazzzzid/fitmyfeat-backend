# Requirements Document

## Introduction

This phase gives a platform operator one place to read audit and security records. It does not store passwords, tokens, or request bodies. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Audit reads

1. THE Gym_Platform SHALL list the newest audit rows for platform, organization, permission, tenant status, subscription, support, and all admin actions.
2. Organization activity for one gym SHALL remain available from the existing paged history.
3. Permission changes SHALL be the role and permission-group audit actions.
4. Tenant status changes SHALL be activation, deactivation, suspension, restoration, and archive.
5. Subscription plan changes from the admin assignment routes SHALL write an audit row.
6. Opening, assigning, and noting a support ticket SHALL write an audit row without the note text.

### Requirement 2: Sign-ins, sessions, and access

1. Login history SHALL include the result and account email and SHALL NOT include a password or hash.
2. Failed login attempts SHALL be the `invalid_credentials` results.
3. A security alert SHALL appear after five failed sign-ins for one account in 60 minutes, and for a locked or disabled sign-in in the last 24 hours.
4. THE session list SHALL show the newest sessions. Revoking one SHALL mark it revoked and write `session_revoked`.
5. API access SHALL be the newest process-scoped requests, with the query string removed.
6. Opening organization activity or a user's logins through this module SHALL record a data-access view.

### Requirement 3: Access

1. Reads SHALL require `view_dashboard`.
2. Session revocation from this module SHALL require `manage_users`.
