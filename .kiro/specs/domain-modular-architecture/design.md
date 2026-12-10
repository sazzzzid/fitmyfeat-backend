# Design

Source: `requirements.md` in this folder. This migration changes source layout and import boundaries only.

No route, status code, response body, error string, permission name, or database behavior changes. No new Prisma migration. No new package. No microservice split. No event bus, outbox, or CQRS.

`AI_RULES.md` still governs product behavior. Its section 5 folder tree is the old layout. Task 22 replaces that tree after the move. Product sections are not edited.

## Current code this design is based on

`AppModule` in `src/app.module.ts` imports 33 feature modules and registers `JwtAuthGuard`, `PermissionsGuard`, and `PlatformPolicyGuard` globally. Prisma lives in `src/infrastructure/database/`. Business code lives in `src/modules/<capability>/` as controllers, services, rules, and DTOs. Unit specs sit next to that code and match `**/*.spec.ts`. End-to-end specs stay matched by `**/*.e2e-spec.ts`. There is no `forwardRef` today.

`nest-cli.json` copies `modules/auth/assets/**/*`. That asset path moves with authentication.

These facts decide the move. They are not new product rules:

- `users` is the account API. Staff sign-in uses the same account. Members have no account. Session create, revoke, and the JWT strategy live in `auth.service.ts` and `strategies/jwt.strategy.ts`, not in a separate module.
- `organizations` and `gyms` both read and write the `gyms` table. Organization routes are Super Admin gym administration. Gym routes are the owner profile, setup, and configuration.
- `audit` is one module and one `audit_logs` store. Staff audit is `GET /audit-log` on the staff module. Platform audit is `GET /audit`.
- Marketplace is one Nest module with admin, owner, seller, and support controllers, plus separate services for catalogue, sellers, add-ons, inventory, pickup, payment, support, and reporting. `MarketplaceService` is still shared.
- `finance` is one `FinanceService` with `PlatformFinanceController` (`platform-finance`) and `GymFinanceController` (`gym-finance`).
- `reports` is gym-scoped (`RequireMemberAccess` on `GET /reports`). `dashboard` is the platform dashboard. `gym-overview` is the gym dashboard.
- `websites` is the Super Admin domain and template API (`review_gyms`). `gym-website` is the owner content, gallery, and public page API.
- `message-templates` is platform (`manage_message_templates`). `gym-communications` is the gym (`manage_communications`). They share one module today.
- `PermissionsGuard` decides platform role permissions, gym feature rows, and staff member flags, and it queries Prisma itself.
- There is no screen-entitlement module and no separate sessions module.

## Layering rule

Do not introduce `presentation/`, `application/use-cases/`, `domain/entities/`, or repository interfaces as part of a move. The current controller is the presentation layer. The current service is the application layer. Existing `*-rules.ts` and `*-state.ts` files are the domain rules. Prisma calls stay inside the service that owns them.

A later change may split a capability into the complex template in requirement section 7.2 only when that change is the task, and only for membership assignment or marketplace payment. Empty pass-through classes are not allowed.

## Composition

`src/main.ts` stays. `src/app.module.ts` moves to `src/app/app.module.ts`.

`AppModule` imports `ConfigModule`, `InfrastructureModule`, and the domain root modules. It remains the only place that registers the three global guards. It still contains no business logic.

Create a domain root module in the same change as its first child. Do not add empty folders for capabilities that have not moved.

```text
AppModule
  ConfigModule
  InfrastructureModule
    Prisma (database client, seed, row locks, prisma errors)
    HealthModule
  IdentityModule
  PlatformModule
  GymModule
  MarketplaceModule
```

`PlatformSeedService` lives in `src/platform/`, not next to the Prisma client, because it imports business modules. `DatabaseModule` exports only `PrismaService`. Marketplace catalogue rows are seeded by `MarketplaceCatalogSeedService` on startup, so platform does not import marketplace.

Owner profiles live in `src/gym/profile/owner-profile/` so their DTO folder does not collide with the gym profile DTO folder.

## Where each current module goes

| Current path | New path | Move note |
| --- | --- | --- |
| `src/infrastructure/database/` | `src/infrastructure/persistence/prisma/` | Path only. |
| `src/modules/health/` | `src/infrastructure/health/` | |
| `src/modules/auth/` | `src/identity/authentication/` | Includes strategies, cookies, password reset, and session logic. |
| `src/modules/users/` | `src/identity/accounts/` | |
| `src/modules/roles/` | `src/platform/access-control/` | Platform roles and platform permissions. |
| `src/modules/gym-permissions/` | `src/platform/feature-management/gym-feature-entitlements/` | Per-gym feature rows. Not staff RBAC. |
| `src/modules/modules/` | `src/platform/feature-management/feature-catalog/` | Catalogue only. |
| `src/modules/plans/` | `src/platform/subscriptions/plans/` | |
| `src/modules/subscriptions/` | `src/platform/subscriptions/subscription-lifecycle/` | |
| Platform charge methods inside `finance.service.ts` | `src/platform/subscriptions/billing/` | Called by mark-paid and renewal. |
| `src/modules/platform-settings/` | `src/platform/settings/` | |
| `src/modules/operations/` | `src/platform/operations/` | |
| `platform-finance.controller.ts` and platform methods | `src/platform/finance/` | |
| `src/modules/dashboard/` | `src/platform/analytics/dashboard/` | |
| `src/modules/support/` | `src/platform/support/` | |
| `src/modules/audit/` | `src/platform/audit/` | One store. Gym audit read stays a gym controller. |
| `src/modules/organizations/` | `src/platform/organizations/` | |
| `src/modules/gyms/` profile and owner profile | `src/gym/profile/` | `gyms.controller`, `gyms.service`, profile values, logo, owner-profiles. |
| `gym-configuration.*` | `src/gym/configuration/` | |
| `src/modules/onboarding/` | `src/gym/onboarding/` | |
| `src/modules/staff/` except role templates and audit log | `src/gym/staff/` | |
| `role-templates.controller.ts` | `src/gym/access-control/role-templates/` | Staff flags stay on the staff service. |
| `audit-log.controller.ts` | `src/gym/audit/` | Reads the same audit store through the exported audit reader. |
| Member record files | `src/gym/members/records/` | `members.controller`, `member-records.service`, member rules, code, image, documents. |
| Membership files | `src/gym/memberships/` | Products, records, rules, state. |
| `src/modules/attendance/` | `src/gym/attendance/` | |
| `gym-finance.controller.ts` and gym methods | `src/gym/finance/` | |
| `src/modules/leads/` | `src/gym/leads/` | |
| `src/modules/marketing/` | `src/gym/marketing/` | |
| `src/modules/communications/` | `src/gym/communications/` | Both controllers, permissions unchanged. |
| `src/modules/member-support/` | `src/gym/member-support/` | |
| `src/modules/gym-website/` | `src/gym/website/content-management/` | |
| `src/modules/websites/` | `src/gym/website/domain-management/` | Super Admin routes stay `review_gyms`. |
| `src/modules/gym-overview/` | `src/gym/analytics/dashboard/` | |
| `src/modules/reports/` | `src/gym/analytics/reports/` | |
| `src/modules/marketplace/` | `src/marketplace/` | Subfolders below. One Nest module. |

Marketplace subfolders follow the existing services. Do not split `MarketplaceService` in this migration.

```text
marketplace/
  catalog/          marketplace-catalog.*
  sellers/          marketplace-seller.*
  add-ons/          marketplace-addon.*
  inventory/        marketplace-inventory.*
  reservations/     marketplace-pickup.*, marketplace-reservation.ts
  payments/         marketplace-payment.*
  support/          marketplace-support.*
  reporting/        marketplace-report.*, marketplace-activity.*
  compliance/       marketplace-compliance.*
  marketplace.service.ts and the four controllers stay on the parent module
```

There is no requests or complaints service file today. Do not invent those folders.

Do not create `identity/sessions/`. Do not create `platform/feature-management/screen-entitlements/`.

## Shared and guards

Move only generic HTTP code to `src/shared/http/`:

- `public`, `authenticated`, and `current-user` decorators
- `platform-exception.filter`
- `page-query.dto` and `list-query`
- `email-address` and `password` validators
- `api-usage` middleware and platform telemetry counters, to `src/infrastructure/telemetry/`

Leave these with the owner that moves them:

- `permissions.ts`, `role-names.ts`, `role-templates.ts` move with access control and staff templates. They are not shared business constants.
- `gym-status.ts` moves with gym profile.
- `subscription-status.ts` and `plan-currency.ts` move with subscriptions.
- `require-permission`, `require-gym-feature`, `require-member-access`, and `require-audit-scope` move with the guard that reads them.

`JwtAuthGuard` moves to `src/identity/authentication/` and stays registered in `AppModule`.

`PlatformPolicyGuard` moves with `src/platform/settings/` and stays registered in `AppModule`.

`PermissionsGuard` moves to `src/app/permissions.guard.ts`. It keeps its current branches and Prisma queries. Splitting it would risk the 401 and 403 text. It is the one class allowed to read both platform permission rows and gym feature rows. Domain modules must not import it.

## Public imports

A file in `identity/`, `platform/`, `gym/`, or `marketplace/` must not import a file in another of those four trees unless the imported path ends in `/public.ts` or `/public.js`.

Each capability that already has an outside caller gets a `public.ts` that re-exports only those symbols. Add a symbol only when a real caller needs it. First set:

| Owner `public.ts` | Symbols already imported across modules |
| --- | --- |
| identity authentication | `AuthService`. `JwtModule` stays exported from `AuthModule` as it is today. The access-token lifetime moves to config, below. |
| identity accounts | `UsersService`. The register DTO stays inside identity, so it does not need a cross-domain export. |
| platform subscriptions | `isInEffect`, `pickCurrent`, `entitlementsFrom`, `billing-period` helpers, `SubscriptionsService` |
| platform plans | `plan-values` helpers used by subscription admin |
| platform organizations | `organization-rules` helpers |
| platform settings | `REGISTRATION_CLOSED` |
| platform feature entitlements | `ensureGymFeaturePermissions` |
| gym profile | `GymsService.getMine` and the other methods current callers use, `gym-code`, `gym-profile-values`, `gym-logo` readers |
| gym members | `membership-state`, `member-values` |
| gym staff | `StaffService` |
| gym finance | `parseFinanceRange`, `unpaidGap`, `FINANCE_RANGE_INVALID` |
| gym attendance | `attendance-rules` helpers |
| gym leads | `LeadsService`, `lead-rules` |
| gym website | `WebsitesService` |
| platform finance | `FinanceService` methods that subscriptions use for a platform charge, `commissionPaise` |

`subscription-state.ts` imports Prisma types today. Re-export the functions as they are. Do not redesign the signatures in this migration.

Same-domain imports may use relative paths. A gym capability may import another gym capability's service file. The checker does not treat that as a boundary violation.

`shared/` and `infrastructure/` must not import the four business domains.

No file under the four domains may import `src/modules/` once that capability has moved. Do not leave a compatibility re-export at the old path. Update every import in the same change.

## Cycles that already exist

These are file cycles, not `forwardRef` cycles. The move must not add a Nest `forwardRef`.

1. Identity and platform settings. `auth.service.ts` imports `REGISTRATION_CLOSED`. `platform-settings.service.ts` imports `ACCESS_TOKEN_MAX_AGE_SECONDS` from `access-cookie.ts`. Break it while moving settings: move `ACCESS_TOKEN_MAX_AGE_SECONDS` to `src/config/access-token.ts`, and export `REGISTRATION_CLOSED` from platform `public.ts`. Identity may import that constant. Platform settings may import config. Identity must not import a platform service.

2. Gym and platform subscriptions. Gym configuration and website code call `entitlementsFrom`, `isInEffect`, and `pickCurrent`. Owner subscription actions call `GymsService.getMine`. Keep both calls. Do not copy `getMine` into subscriptions, because the 404 and ownership text live there. Record the pair in `scripts/architecture-allowlist.txt`. The checker rejects any other cycle between the four domain roots.

Platform subscriptions calling gym `getMine` is an exported provider, which is the allowed synchronous contract. The allowlist exists only because gym also calls back into subscription state.

## Shared tables

Do not split tables.

- `gyms` has two application owners: `platform/organizations` and `gym/profile` plus `gym/configuration`. Each uses its own service. Neither imports the other's service to write a column it does not own today. Both may keep their current Prisma queries. This is an explicit exception to the "no cross-domain table query" rule until a reviewed schema change.
- `audit_logs` stays one table behind `platform/audit`. The gym audit controller calls the exported reader. It does not gain its own table.
- `user_accounts` stay in identity. Staff and owner relationships stay on the gym services that already load them.

A move that needs a new migration stops. Folder changes do not get a migration.

## Finance split

`finance.service.ts` is the one service split. Split by the methods each controller calls, not by a rewrite.

- Platform controller methods, settlement, refund, commission, and the charge methods `SubscriptionsService` already calls move to `src/platform/finance/` and `src/platform/subscriptions/billing/` as they are grouped today. Billing owns creating the charge on mark-paid, renewal, and mark-failed. Platform finance owns list, refund, settlement, and the platform report. If a method is used by both, it stays in platform finance and billing calls that exported method.
- Gym income, expense, outstanding, ledger, invoice, receipt, and gym report methods move to `src/gym/finance/`.
- `finance-values.ts` splits the same way. `commissionPaise` stays with platform finance. `parseFinanceRange`, `unpaidGap`, and `FINANCE_RANGE_INVALID` stay with gym finance because communications already uses them.
- Error strings and transaction boundaries stay in the method that moves. Do not change a transaction into two writes.

`SubscriptionsModule` then imports the platform finance module, not the gym finance module.

## Members and memberships

Move files. Do not merge `MembersService`, `MemberRecordsService`, and `MembershipRecordsService`, and do not split a method.

`membership-state.ts` is the contract attendance, finance, marketplace pickup, reports, and gym overview already import. After the move they import it from gym `public.ts` when the caller is outside `gym/`. Callers inside `gym/` may import the file directly.

Assign, renew, and switch keep the payment row and the transaction that already wraps the membership write and the ledger write.

## Authorization placement

Platform role checks stay in `platform/access-control`. Gym feature on/off stays in `platform/feature-management/gym-feature-entitlements`. Staff view, create, and manage flags stay in `gym/staff` and `gym/access-control`. A feature row does not grant a staff flag, and a staff flag does not enable a feature. That is existing guard behavior. The move must not reorder the checks.

`GET /auth/me` stays on the authentication controller. Its permission list behavior is unchanged.

## Marketplace collaboration

Marketplace already calls subscription state and membership state. After the move those are `public.ts` imports. Marketplace must not import a gym or platform repository file. No new marketplace port is added.

## Architecture check

`scripts/check-architecture.mjs` is plain Node. `pnpm arch:check` runs it. No dependency-cruiser and no new package.

The script fails when:

- a business domain file imports another business domain except through `/public.ts` or `/public.js`
- `src/shared/` or `src/infrastructure/` imports a business domain
- a business domain file imports `src/modules/`
- a new import cycle appears between `identity`, `platform`, `gym`, and `marketplace`, other than the allowlisted gym and platform subscription pair
- a file imports `forwardRef` from `@nestjs/common`

`src/modules/` may still import anything while it exists. The phase 6 task deletes `src/modules/` and then any import of that path fails.

Add `pnpm arch:check` to the build job in `.github/workflows/deploy.yml` before `pnpm run build`. Do not add `pnpm test:e2e` to that workflow. It needs a database this deploy job does not provide. `pnpm test` stays the local gate for each task.

## Tests and docs

Each move task runs `pnpm exec tsc --noEmit -p tsconfig.build.json` and `pnpm test`. Run the e2e file that covers the moved routes when one exists. Do not delete a spec because the path changed. Specs move with the file they test.

Do not move `test/*.e2e-spec.ts` into `test/e2e/` in the same change as a domain move. Task 21 does that alone. The e2e Vitest config already includes `**/*.e2e-spec.ts`, so the include pattern can stay.

Update `.kiro/specs/` path references only when a moved file is named in a spec. Do not rewrite those specs' product rules.

## Stop conditions

Stop and report, do not guess, when:

- a move requires a schema change or a new migration
- a controller serves both a platform caller and a gym caller and the table above would split that route
- breaking the allowlisted cycle would change `getMine` or entitlement results
- a public export would have to reveal a password, hash, token, or reset secret
