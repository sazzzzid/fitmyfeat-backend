# Implementation Plan

Source: `requirements.md` and `design.md` in this folder.

Each task is one reviewable change. Move files and fix imports. Do not change routes, status codes, error strings, permission names, or Prisma schema. Do not add a package, a `forwardRef`, an event bus, a repository interface, or a use-case class. Do not leave a re-export at the old path.

Run `pnpm exec tsc --noEmit -p tsconfig.build.json`, `pnpm run arch:check` once that script exists, and `pnpm test` before closing a task. Run the listed e2e file when the task names one.

## Phase 0 — Baseline

- [x] 1. Record the baseline
  - List Nest module imports, the private cross-module imports, controller paths, and every `forwardRef`.
  - Write the result in `baseline.md` in this folder.
  - Run `pnpm exec tsc --noEmit -p tsconfig.build.json`, `pnpm run lint`, and `pnpm test`. Record pass or the current failures. Do not "fix" unrelated failures.
  - _Requirements: section 12 phase 0, ARCH-063_

## Phase 1 — Foundations

- [x] 2. Move the composition root
  - Move `src/app.module.ts` to `src/app/app.module.ts` and update `src/main.ts` plus every test import.
  - Keep importing the existing `src/modules/*` modules. Do not create empty domain folders.
  - _Requirements: ARCH-002, ARCH-006, NFR-008_

- [x] 3. Move the Prisma client
  - Move `src/infrastructure/database/` to `src/infrastructure/persistence/prisma/`.
  - Update imports. Do not edit `prisma/schema.prisma` or any file in `prisma/migrations/`.
  - _Requirements: ARCH-042, ARCH-046, ARCH-048_

- [x] 4. Move generic HTTP code
  - Move the decorators, filter, pagination, list query, email validator, and password validator named in the design to `src/shared/http/`.
  - Move API usage telemetry to `src/infrastructure/telemetry/`.
  - Leave permission constants, gym status, subscription status, and `PermissionsGuard` where they are.
  - _Requirements: ARCH-050, ARCH-052_

- [x] 5. Add the architecture check
  - Add `scripts/check-architecture.mjs` and `pnpm arch:check` with the rules in the design, including `scripts/architecture-allowlist.txt` for the gym and platform subscription pair.
  - Add `pnpm arch:check` to the build job in `.github/workflows/deploy.yml` before `pnpm run build`.
  - Do not add e2e tests to that workflow.
  - _Requirements: ARCH-004, ARCH-005, ARCH-062_

## Phase 2 — Identity and authorization

- [x] 6. Move identity
  - Move `src/modules/auth/` to `src/identity/authentication/`, including session and JWT strategy code. Do not create `identity/sessions/`.
  - Move `src/modules/users/` to `src/identity/accounts/`.
  - Update the `nest-cli.json` auth asset path.
  - Move `ACCESS_TOKEN_MAX_AGE_SECONDS` to `src/config/access-token.ts` so platform settings no longer imports authentication.
  - Keep the current `AuthModule` exports (`AuthService` and `JwtModule`). `UsersModule` already depends on `AuthService`. Export `UsersService` from accounts.
  - _Requirements: ARCH-013, ARCH-014, ARCH-015, ARCH-016, section 15 item 1_

- [x] 7. Move platform access control
  - Move `src/modules/roles/` to `src/platform/access-control/`.
  - Keep gym role templates in the staff module until task 11.
  - Move `JwtAuthGuard` to identity authentication. Move `PermissionsGuard` to `src/app/permissions.guard.ts` without changing its branches.
  - _Requirements: ARCH-026, ARCH-033, ARCH-034_

- [x] 8. Move feature entitlements
  - Move `src/modules/gym-permissions/` to `src/platform/feature-management/gym-feature-entitlements/`.
  - Move `src/modules/modules/` to `src/platform/feature-management/feature-catalog/`.
  - Do not create a screen-entitlement module. Do not merge the catalogue with per-gym rows.
  - Export `ensureGymFeaturePermissions` from platform `public.ts`.
  - _Requirements: ARCH-027, ARCH-028, ARCH-029, ARCH-032, ARCH-036_

- [x] 9. Prove authorization did not change
  - Run `test/permission-enforcement.property.e2e-spec.ts`, `test/gym-feature-permissions.e2e-spec.ts`, and `test/permission-backfill.property.e2e-spec.ts` against the test database, not `.env` `DATABASE_URL`.
  - A missing session stays 401. A disabled permission stays 403 with the current text.
  - _Requirements: ARCH-033, section 11_

## Phase 3 — Gym core

- [x] 10. Move gym profile, configuration, and onboarding
  - Move owner gym profile, logo, and `src/modules/owner-profiles/` to `src/gym/profile/`.
  - Move `gym-configuration.*` to `src/gym/configuration/`.
  - Move `src/modules/onboarding/` to `src/gym/onboarding/`.
  - Export `GymsService`, gym code, profile values, and logo readers from gym `public.ts`.
  - Both this module and organizations may keep querying the `gyms` table. Do not split that table.
  - _Requirements: ARCH-018, ARCH-044 exception in the design, TEN-001_

- [x] 11. Move staff and gym role templates
  - Move staff records to `src/gym/staff/`.
  - Move `role-templates.controller.ts` to `src/gym/access-control/role-templates/`. Leave staff flag checks in the staff service.
  - Export `StaffService` from gym `public.ts`.
  - _Requirements: ARCH-030, ARCH-031, TEN-004_

- [x] 12. Separate member records from memberships
  - Move member record, code, image, and document files to `src/gym/members/records/`.
  - Move membership products, membership records, membership rules, and `membership-state.ts` to `src/gym/memberships/`.
  - Do not merge or split the three existing services. Keep the current transaction around a membership change and its payment row.
  - _Requirements: ARCH-022, ARCH-023, ARCH-024, ARCH-025_

- [x] 13. Move attendance
  - Move `src/modules/attendance/` to `src/gym/attendance/`.
  - Import membership state from the gym membership path, not from a deleted module path.
  - _Requirements: ARCH-018, TEN-002_

- [x] 14. Split finance
  - Move platform finance methods and `platform-finance.controller.ts` to `src/platform/finance/`.
  - Move the charge writes used by mark-paid, renewal, and mark-failed to `src/platform/subscriptions/billing/`.
  - Move gym finance methods and `gym-finance.controller.ts` to `src/gym/finance/`.
  - Split `finance-values.ts` as the design says. Communications keeps calling `parseFinanceRange` and `unpaidGap`.
  - Subscriptions must import platform finance, not gym finance.
  - Run `test/gym-finance-transactions.e2e-spec.ts`.
  - _Requirements: ARCH-019, ARCH-045, NFR-004_

## Phase 4 — Platform

- [x] 15. Move organizations
  - Move `src/modules/organizations/` to `src/platform/organizations/`.
  - Import gym code and profile value helpers from gym `public.ts`. Do not import gym service files.
  - _Requirements: ARCH-017, INT-001_

- [x] 16. Move plans and subscriptions
  - Move `src/modules/plans/` to `src/platform/subscriptions/plans/`.
  - Move `src/modules/subscriptions/` to `src/platform/subscriptions/subscription-lifecycle/`.
  - Owner subscription actions keep calling `GymsService.getMine` through gym `public.ts`.
  - Gym configuration keeps calling `entitlementsFrom` through platform `public.ts`.
  - Confirm the allowlist contains only that pair.
  - _Requirements: ARCH-017, ARCH-005, section 15 item 6_

- [x] 17. Move platform settings, operations, support, audit, and dashboard
  - Move each module to the path in the design.
  - Export `REGISTRATION_CLOSED` and organization rule helpers through platform `public.ts`.
  - Keep one audit store. Do not add a gym audit table.
  - _Requirements: ARCH-017, ARCH-020, section 15 item 3_

## Phase 5 — Website, communication, marketplace

- [x] 18. Move website, communications, and the remaining gym modules
  - Move `websites` to `src/gym/website/domain-management/` and `gym-website` to `src/gym/website/content-management/`. Do not merge the services. `review_gyms` stays on the domain routes.
  - Move communications, leads, marketing, and member support to the gym paths in the design. Platform template routes keep `manage_message_templates`.
  - Move `gym-overview` to `src/gym/analytics/dashboard/` and `reports` to `src/gym/analytics/reports/`.
  - Move the gym `audit-log` controller to `src/gym/audit/` and call the exported audit reader.
  - _Requirements: ARCH-020, ARCH-021, ARCH-018_

- [x] 19. Move marketplace under its own domain
  - Move `src/modules/marketplace/` to `src/marketplace/` and group files into the subfolders in the design.
  - Keep one `MarketplaceModule` and do not split `MarketplaceService`.
  - Replace subscription and membership imports with `public.ts` imports.
  - Do not add requests or complaints folders.
  - _Requirements: ARCH-037, ARCH-038, ARCH-039, ARCH-040_

## Phase 6 — Remove the old tree

- [x] 20. Delete the legacy module tree
  - Delete empty `src/modules/` paths and any temporary shim found in review.
  - Confirm no source file imports `src/modules/`.
  - Confirm `rg forwardRef src` is empty.
  - _Requirements: section 12 phase 6, ARCH-004, ARCH-005_

- [x] 21. Move end-to-end specs
  - Move `test/*.e2e-spec.ts` to `test/e2e/`. Leave helpers, fixtures, and factories in place.
  - Do this in its own change. The Vitest include pattern already matches the new path.
  - _Requirements: ARCH-061_

- [x] 22. Update layout docs and confirm the gates
  - Replace the folder tree in `AI_RULES.md` section 5 with the new layout. Do not edit product rules.
  - Update `.kiro/specs/` references that name a moved path.
  - Run `pnpm exec tsc --noEmit -p tsconfig.build.json`, `pnpm run lint`, `pnpm run arch:check`, and `pnpm test`.
  - Run `pnpm run build`.
  - _Requirements: section 14 acceptance criteria, NFR-001, NFR-007_
