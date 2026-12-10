# Requirements Document

## Introduction

A Gym and a Member each get a 4-digit code that a person can read and type. The code is not the database identity. `Gym.id` and `Member.id` stay UUIDs, and every existing route keeps using those UUIDs.

The user confirmed these decisions:

- Generate the Gym code when the Gym row is created. Generate the Member code when the Member row is created.
- The caller cannot submit or change either code.
- A Gym code is unique across the platform. A Member code is unique only inside its Gym. Two Gyms may both have Member `0042`.
- Store the code as four characters, including leading zeros. `0042` is not `42`.
- The existing Member `attendanceCode` stays a separate attendance value. It is not this code.
- No new Permission and no new route.

## Glossary

- **Gym_Code**: Four digits, `0001` through `9999`, stored on the Gym. Unique among all Gyms. `0000` is not used.
- **Member_Code**: Four digits, `0001` through `9999`, stored on the Member. Unique among Members of the same Gym.
- **Gym_Id**: The existing Gym UUID. Unchanged.
- **Member_Id**: The existing Member UUID. Unchanged.

## Requirements

### Requirement 1: Gym code

**User Story:** As a Gym_Owner, I want my gym to have a short number, so that I can quote it without using the UUID.

#### Acceptance Criteria

1. WHEN a Gym is created by the owner or by organization create, THE Gym_Platform SHALL store one Gym_Code on that Gym in the same transaction as the Gym row.
2. THE Gym_Platform SHALL choose the smallest Gym_Code from `0001` through `9999` that no other Gym has. `0000` is not used.
3. THE Gym_Platform SHALL NOT accept `gymCode` from the request body. A body that includes `gymCode` SHALL be rejected by the existing unknown-field rule.
4. THE Gym_Platform SHALL NOT provide an update that changes a stored Gym_Code.
5. WHEN every value from `0001` through `9999` is already stored, THE Gym_Platform SHALL reject the Gym create with 409 `Gym code is not available` and SHALL store no Gym.
6. WHEN two Gym creates run at the same time, THE Gym_Platform SHALL store a different Gym_Code on each Gym.
7. WHEN this requirement is added and Gyms already exist, THE Gym_Platform SHALL assign a Gym_Code to each existing Gym without changing that Gym's UUID or any other column.
8. THE Gym_Platform SHALL return `gymCode` on every response that already returns a Gym. `gymCode` is a string of length 4. No existing response key changes type or meaning.

### Requirement 2: Member code

**User Story:** As a Gym_Owner, I want each member to have a short number inside my gym, so that staff can find that member without the UUID.

#### Acceptance Criteria

1. WHERE the caller may create a Member under the existing member rules, WHEN the Member is stored, THE Gym_Platform SHALL store one Member_Code for that Gym in the same transaction as the Member row.
2. THE Gym_Platform SHALL choose the smallest number from `0001` through `9999` that is not already stored for that Gym.
3. THE Gym_Platform SHALL allow the same Member_Code on Members of different Gyms.
4. THE Gym_Platform SHALL NOT accept `memberCode` from the request body. A body that includes `memberCode` SHALL be rejected by the existing unknown-field rule.
5. THE Gym_Platform SHALL NOT provide an update that changes a stored Member_Code. Leave, restore, and profile edits keep the same Member_Code.
6. WHEN that Gym already has a Member for every value from `0001` through `9999`, THE Gym_Platform SHALL reject the Member create with 409 `Member code is not available` and SHALL store no Member.
7. WHEN two Member creates for the same Gym run at the same time, THE Gym_Platform SHALL store a different Member_Code on each Member.
8. WHEN this requirement is added and Members already exist, THE Gym_Platform SHALL assign a Member_Code inside each Gym without changing that Member's UUID, `attendanceCode`, or any other column.
9. THE Gym_Platform SHALL return `memberCode` on every response that already returns a Member. `memberCode` is a string of length 4. No existing response key changes type or meaning.
10. THE Member list and the existing Member search SHALL keep using the UUID for `/members/:id`. A Member_Code in that path SHALL NOT select a Member.

### Requirement 3: Boundaries

**User Story:** As a platform operator, I want these codes to stay display values, so that existing access checks do not change.

#### Acceptance Criteria

1. THE Gym_Platform SHALL keep authorizing Gym and Member routes by the authenticated session and the UUID, not by Gym_Code or Member_Code.
2. THE Gym_Platform SHALL NOT add a public lookup by Gym_Code or Member_Code.
3. THE Gym_Platform SHALL leave `attendanceCode` unchanged. Creating a Member SHALL NOT set `attendanceCode`.
4. THE Gym_Platform SHALL NOT add a Permission for reading or generating either code.
5. A failed Gym create or Member create SHALL leave no code reserved for a row that was not stored.
