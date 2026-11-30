# Requirements Document

## Introduction

This phase returns one current report for the gym. The user confirmed it on 2026-11-29. The existing attendance, lead, and class report routes stay available.

## Requirements

### Requirement 1: Current counts

1. The member section SHALL count total, active, inactive, and left members using the same active rule as the gym overview.
2. The membership section SHALL count staying members by product name.
3. Attendance SHALL use the current UTC month. Renewals SHALL count renew actions for this UTC month and the last 30 days, with no amounts.
4. Leads SHALL count open enquiries, conversions, and the conversion percent.

### Requirement 2: Operations

1. The trainer section SHALL count assigned members and present days in the current UTC month.
2. The class section SHALL count this month's sessions, bookings that are not cancelled, and attended bookings.
3. Retention SHALL be the share of members who have not left.
4. The branch section SHALL count staying and active members for each branch and for members with no branch.
5. Activity SHALL be the newest 20 gym audit rows, with the action and actor email only.
