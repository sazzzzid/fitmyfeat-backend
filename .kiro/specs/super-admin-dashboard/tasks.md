# Implementation Plan

## Overview

Add `GET /dashboard/operations` for Super Admin platform usage. Leave `GET /dashboard` as the four Phase 1 counts. Do not return revenue.

## Tasks

- [x] 1. Record process request and error counts
  - Add `src/common/telemetry/platform-telemetry.ts` and `api-usage.middleware.ts`. Count completed responses in this process. Keep at most 20 server errors, with method and path only.
  - Apply the middleware from `src/app.module.ts`.
  - _Requirements: 4.2, 4.4_

- [x] 2. Add logo storage totals
  - Add `readLogoStorage` to `src/modules/gyms/gym-logo.ts`. A missing directory is 0 bytes and 0 files.
  - _Requirements: 4.1_

- [x] 3. Add the operations read
  - Add `GET /dashboard/operations` on the dashboard controller. Require `view_dashboard`. Build the body in `DashboardService` from one repeatable-read transaction plus the storage and process counters.
  - Map inactive gyms to `setup_in_progress` plus `pending`. Keep `suspendedGyms` at 0. Use the existing in-effect subscription rule for plan distribution.
  - Do not add a permission, a gym status, or a money field. Do not change `GET /dashboard`.
  - _Requirements: 1, 2, 3, 4.3, 4.5, 5_

- [x] 4. Test the operations dashboard
  - Unit-test the count mapping, the empty plan list, the missing logo directory, and the process counter.
  - E2E-test an empty platform, one active gym on a plan with a member and a staff user, storage bytes, a disabled `view_dashboard`, and the unchanged `GET /dashboard` keys.
  - _Requirements: 1, 2, 3, 4, 5_
