# Requirements Document

## Introduction

This phase records gym visits. The user confirmed it on 2026-11-29. It does not add a member login or send alerts.

## Requirements

### Requirement 1: Check-in and check-out

1. A receptionist SHALL check a member in by member id.
2. A scan SHALL check a member in by that member's attendance code.
3. A member SHALL have at most one open visit.
4. Check-in SHALL reject a member who has left, an inactive or suspended account, and a membership that is not in effect.
5. Check-out SHALL close the open visit.

### Requirement 2: Reports and corrections

1. History SHALL list the newest 50 visits.
2. Daily and monthly reports SHALL count distinct members by UTC day.
3. A correction SHALL change the check-in time, check-out time, or note and SHALL mark the visit corrected.
4. Alerts SHALL list members with a membership in effect and no visit in 7 days, and visits left open from a previous UTC day.

### Requirement 3: Overview

1. `GET /gym/overview` SHALL set attendance `recorded` to true and fill `today` and `month` from stored visits.
2. `GET /dashboard` SHALL stay unchanged.
