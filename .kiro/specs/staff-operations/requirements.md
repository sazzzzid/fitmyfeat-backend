# Requirements Document

## Introduction

This phase extends the existing staff accounts. Create, permission flags, disable, enable, and the audit log stay. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: Rosters and profile

1. Trainers SHALL be staff whose title is `trainer`. Receptionists SHALL be staff whose title is `reception`. Managers SHALL be staff whose template is `Manager`.
2. A profile SHALL store an optional phone and bio.
3. The existing create, update, disable, and enable routes SHALL stay.

### Requirement 2: Assignment, shifts, attendance, and leave

1. A member SHALL have at most one trainer, and that staff member SHALL have the title `trainer` and SHALL NOT be disabled.
2. Shifts SHALL be one row per weekday, from 0 to 6, with an end time after the start time.
3. Staff attendance SHALL be `present` or `absent` for one date, separate from member visits.
4. Leave SHALL be requested, then approved or rejected. An overlapping open or approved request SHALL be rejected.

### Requirement 3: Activity

1. Staff activity SHALL remain `GET /audit-log`. This phase SHALL NOT add audit actions.
