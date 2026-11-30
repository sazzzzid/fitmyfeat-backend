# Implementation Plan

## Tasks

- [x] 1. Add inactive, suspended, and archived
  - Add the enum values and `verifiedAt` and `archivedAt` in a new migration. Count those statuses on `GET /dashboard/operations`.
  - _Requirements: 3.1, operations counts_

- [x] 2. Add organization reads and writes
  - Add `src/modules/organizations/` with list, profile, create, edit, owner assignment, verification, history, and branch overview. Require `review_gyms`.
  - _Requirements: 1, 2, 4_

- [x] 3. Enforce the lifecycle
  - Allow only the transitions in the requirements. Keep owner setup and `POST /gyms/:id/activate` unchanged. A non-active gym stays blocked by the existing active-gym checks.
  - _Requirements: 3_

- [x] 4. Test organization management
  - Unit-test the allowed and rejected transitions. E2E-test create, search, verify, suspend, restore, archive, owner assignment, history, branches, and a gym owner forbidden from the list.
  - _Requirements: 1, 2, 3, 4_
