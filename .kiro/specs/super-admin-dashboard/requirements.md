# Requirements Document

## Introduction

This phase adds one Super Admin operations dashboard. It reports how the platform is being used: organizations, people, plans, modules, stored logo files, requests handled by this process, service availability, application errors, and recent audit activity.

The user confirmed this phase on 2026-11-29 and excluded Super Admin revenue monitoring. These rules make that request testable:

- `GET /dashboard` stays the four Phase 1 counts. This phase does not add keys to that body.
- The operations read is `GET /dashboard/operations`. It requires `view_dashboard`. No new Permission is added.
- The body has no revenue, commission, settlement, income, invoice, or attendance field, and no amount in paise.
- Gym status values stay `setup_in_progress`, `pending`, and `active`. This phase does not add `inactive` or `suspended`.
- `inactiveGyms` is the count of gyms whose status is `inactive`.
- `suspendedGyms` is the count of gyms whose status is `suspended`. `archivedGyms` is the count of gyms whose status is `archived`.
- `newRegistrations` is the count of gyms whose `submittedAt` is within the last 30 days, measured from the time of the read. A gym that has not been submitted is not included.
- `totalMembers` counts Member rows that have not left. `totalGymOwners` counts user accounts whose role is `Gym_Owner`. `totalStaffUsers` counts every staff row, including disabled staff.
- Subscription distribution counts gyms by the plan code of the subscription that is in effect. A gym with no subscription in effect is `none`. Plan prices are not returned.
- Feature usage counts gyms that have at least one row in each module. It is not a list of people and not a money total.
- Storage usage is the byte size and file count of gym logo files on this server. There is no cloud storage account.
- API usage and application errors are counts kept in this process. They reset when the process starts. They do not store request bodies, query strings, tokens, or error text.
- Recent activities are the newest audit rows, without the audit detail and without the actor email.

## Glossary

- **Operations_Dashboard**: The `GET /dashboard/operations` body defined in the design.
- **In_Effect**: A subscription whose stored status is `trialing` or `active` and whose period end is after the time of the read. This is the existing subscription rule.
- **Process_Usage**: Request and error counts since this API process started.

Phase 1 through Phase 6 terms keep their existing meaning.

## Requirements

### Requirement 1: Operations read

**User Story:** As a Super_Admin, I want one platform operations view, so that I can see usage without opening every gym.

#### Acceptance Criteria

1. WHERE the caller has `view_dashboard` enabled, WHEN operations are requested, THE Gym_Platform SHALL return the Operations_Dashboard.
2. IF the caller is not authenticated, THEN THE Gym_Platform SHALL reject the read with the existing unauthenticated error.
3. IF `view_dashboard` is disabled, THEN THE Gym_Platform SHALL reject the read with the existing permission error.
4. THE Gym_Platform SHALL NOT add a Permission for this read.
5. WHEN `GET /dashboard` is requested, THE Gym_Platform SHALL return only `userCount`, `setupInProgressCount`, `pendingCount`, and `activeCount`.

### Requirement 2: Organization and account counts

**User Story:** As a Super_Admin, I want organization and account totals, so that I can see the size of the platform.

#### Acceptance Criteria

1. THE Gym_Platform SHALL set `totalGyms` to the number of Gym rows and `activeGyms` to the number whose status is `active`.
2. THE Gym_Platform SHALL set `inactiveGyms` to the number of Gym rows whose status is `inactive`.
3. THE Gym_Platform SHALL set `suspendedGyms` to the number of Gym rows whose status is `suspended`, and `archivedGyms` to the number whose status is `archived`.
4. THE Gym_Platform SHALL set `newRegistrations` to the number of Gym rows whose `submittedAt` is greater than or equal to 30 days before the read.
5. THE Gym_Platform SHALL set `totalMembers` to the number of Member rows whose `leftAt` is null.
6. THE Gym_Platform SHALL set `totalGymOwners` to the number of User_Account rows whose role name is `Gym_Owner`.
7. THE Gym_Platform SHALL set `totalStaffUsers` to the number of Staff_Member rows.

### Requirement 3: Plans and module usage

**User Story:** As a Super_Admin, I want plan mix and module use, so that I can see which parts of the product gyms use.

#### Acceptance Criteria

1. THE Gym_Platform SHALL count each Gym once, under the plan code of its subscription In_Effect, or under `none` when it has no subscription In_Effect.
2. THE Gym_Platform SHALL include every stored plan code, using 0 when no Gym is on that plan.
3. THE Gym_Platform SHALL NOT return a plan price, a charge, a commission, or a payment amount.
4. THE Gym_Platform SHALL return how many Gyms have at least one Member, Staff_Member, Membership, Expense, Message, and Subscription. A left Member and a disabled staff member still count as use of that module.

### Requirement 4: Storage, requests, health, errors, and activity

**User Story:** As a Super_Admin, I want operational signals, so that I can see storage, traffic, failures, and recent changes.

#### Acceptance Criteria

1. THE Gym_Platform SHALL return the total byte size and file count of the gym logo directory. A missing directory is 0 bytes and 0 files.
2. THE Gym_Platform SHALL return Process_Usage for requests completed by this process, split into success (status below 400), client error (400 to 499), and server error (500 and above).
3. THE Gym_Platform SHALL report the API as up and the database as up when the operations read succeeds.
4. THE Gym_Platform SHALL return the newest application errors recorded by this process, at most 20, each with the time, status code, method, and path. The path SHALL NOT include a query string. The entry SHALL NOT include an error message, a token, or a request body.
5. THE Gym_Platform SHALL return the newest 20 audit rows from every gym and from the platform, ordered by time then identifier, with the action, target type, target id, gym id, and time. It SHALL NOT return the audit detail or the actor email.

### Requirement 5: Revenue stays out

**User Story:** As the platform operator, I want this dashboard limited to operations, so that revenue monitoring is not added here.

#### Acceptance Criteria

1. THE Operations_Dashboard SHALL NOT contain revenue, attendance, commission, settlement, income, invoice, or an amount in paise.
2. This phase SHALL NOT change finance reports, subscription prices, or Gym_Status transitions.
