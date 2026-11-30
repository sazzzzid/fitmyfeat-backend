# Requirements Document

## Introduction

This phase gives a gym owner one business summary for their own gym. It does not replace the platform dashboard. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Gym summary

1. THE overview SHALL belong to the caller's gym.
2. THE overview SHALL count active members, inactive members, and left members.
3. New registrations SHALL be members created in the last 30 days who have not left.
4. Expiring memberships SHALL be in effect and ending within 7 days.
5. Membership distribution SHALL group the gym's current members by product name.
6. Renewal statistics SHALL count renewals for the current month and the last 30 days and SHALL NOT include an amount.

### Requirement 2: Staff and activity

1. THE trainer overview SHALL count trainers and other staff, including disabled staff.
2. Notifications SHALL report the new-registration count and the expiring-membership count.
3. Recent activities SHALL include gym audit rows, member registration, and membership payment actions.
4. Attendance and lead counts SHALL come from their own modules. THE overview SHALL NOT include class data.

### Requirement 3: Access

1. A gym owner with `manage_members`, or staff with view access, SHALL be able to read the overview.
2. THE gym SHALL be `active`.
3. `GET /dashboard` SHALL keep its existing four keys.
