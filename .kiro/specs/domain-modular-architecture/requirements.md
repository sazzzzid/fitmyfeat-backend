# FitMyFeat Backend Architecture Requirements

**Document type:** Architecture Requirements
**Project:** FitMyFeat SaaS Backend
**Architecture target:** Domain-oriented modular monolith with pragmatic Clean Architecture
**Status:** Proposed target architecture
**Primary stack:** NestJS, TypeScript, Prisma, PostgreSQL, pnpm

---

## 1. Purpose

This document defines the target backend architecture and the requirements for restructuring the existing FitMyFeat backend.

The purpose of the restructuring is to make the codebase easier to understand, extend, test, and maintain as the platform grows. The architecture must establish clear ownership of business capabilities, keep platform-level and gym-level authorization separate, and prevent unrelated business modules from becoming tightly coupled.

This is an internal code-organization and dependency-boundary change. It does **not** require splitting the application into microservices or replacing the existing technology stack.

## 2. Background and Current Context

The current backend is a NestJS modular application using Prisma and PostgreSQL. Its source includes platform administration, gym management, memberships, attendance, staff and roles, subscriptions, finance, websites, communications, support, reporting, and marketplace capabilities.

The current source structure already groups some files by feature. However, as the number of capabilities has increased, related business functionality is distributed across broad modules and some modules contain multiple responsibilities. Examples include:

- Platform finance and gym finance being exposed from the same finance module.
- Member records, membership products, membership assignments, and membership payments being grouped together under members.
- Platform roles and gym staff roles sharing a broad roles area.
- Gym website content and website/domain management being split across separate modules.
- Platform dashboards and gym dashboards needing distinct data ownership and access rules.
- Marketplace functionality containing several separate capabilities, including catalogue, sellers, inventory, reservations, payments, support, and compliance.

The target architecture must make these business boundaries explicit without introducing unnecessary abstraction.

## 3. Goals

The architecture must:

1. Organize source code around business domains and capabilities rather than only technical file types.
2. Preserve a single deployable NestJS application as a modular monolith.
3. Separate identity, platform administration, gym operations, and marketplace responsibilities.
4. Separate platform-level access control from gym-level staff RBAC.
5. Separate platform-controlled gym feature entitlements from staff permissions.
6. Keep each business domain responsible for its own business rules and data-access implementation.
7. Make dependencies between domains explicit and prevent circular dependencies.
8. Keep HTTP concerns, application orchestration, domain rules, and infrastructure implementation distinct in complex modules.
9. Retain the existing Prisma/PostgreSQL stack and migration history.
10. Allow incremental migration with existing behavior preserved.
11. Keep tests close to the code they verify, with end-to-end tests in a central test directory.
12. Support future growth without requiring every module to adopt heavyweight DDD or CQRS patterns.

## 4. Non-Goals

The restructuring must not:

- Convert the application into microservices.
- Introduce separate databases for each domain.
- Replace NestJS, Prisma, PostgreSQL, or pnpm.
- Rewrite all business logic solely to match a folder template.
- Require every CRUD feature to have entities, value objects, use cases, repositories, factories, and CQRS handlers.
- Introduce CQRS, event sourcing, a message broker, or distributed transactions by default.
- Change public API contracts or database behavior unless a separately reviewed requirement requires it.
- Rename or squash existing Prisma migrations as part of a source-folder move.

## 5. Architecture Overview

FitMyFeat shall use a **domain-oriented modular monolith with pragmatic Clean Architecture inside complex domains**.

The application will remain one NestJS deployment. Business capabilities will be grouped into top-level domains. Each domain will expose a small public interface through its NestJS module and will keep its internal implementation private.

### 5.1 Top-level domains

| Domain | Ownership | Main responsibility |
|---|---|---|
| `identity` | Account and authentication lifecycle | Authentication, accounts, credentials, sessions, verification, and password recovery |
| `platform` | FitMyFeat SaaS platform | Organizations, platform administration, subscriptions, plans, entitlements, platform settings, operations, and platform reporting |
| `gym` | Individual gym operations | Gym profile/configuration, staff, members, memberships, attendance, gym finance, leads, communication, website, and gym reporting |
| `marketplace` | Marketplace business lifecycle | Catalogue, sellers, add-ons, inventory, reservations, payments, requests, complaints, compliance, support, and reporting |
| `infrastructure` | Technical integrations | Database client, storage providers, email/SMS providers, jobs, telemetry, and health checks |
| `shared` | Truly cross-cutting primitives | Generic HTTP utilities, common errors, stable contracts, and test utilities |

`identity`, `platform`, `gym`, and `marketplace` are business domains. `infrastructure` and `shared` are supporting areas, not business domains.

### 5.2 Recommended target source tree

The following is the target organization. Directories should be created when the corresponding capability is moved or implemented; empty placeholder folders are not required.

```text
fitmyfeat-backend/
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed/
│
├── src/
│   ├── main.ts
│   │
│   ├── app/
│   │   ├── app.module.ts
│   │   └── app.bootstrap.ts
│   │
│   ├── config/
│   │   ├── configuration.ts
│   │   ├── environment.validation.ts
│   │   └── frontend-origin.ts
│   │
│   ├── identity/
│   │   ├── identity.module.ts
│   │   ├── authentication/
│   │   ├── accounts/
│   │   └── sessions/
│   │
│   ├── platform/
│   │   ├── platform.module.ts
│   │   ├── organizations/
│   │   ├── access-control/
│   │   │   ├── roles/
│   │   │   ├── permissions/
│   │   │   └── policies/
│   │   ├── subscriptions/
│   │   │   ├── plans/
│   │   │   ├── subscription-lifecycle/
│   │   │   ├── billing/
│   │   │   └── entitlements/
│   │   ├── feature-management/
│   │   │   ├── feature-catalog/
│   │   │   ├── gym-feature-entitlements/
│   │   │   └── screen-entitlements/
│   │   ├── settings/
│   │   ├── finance/
│   │   ├── analytics/
│   │   │   ├── dashboard/
│   │   │   └── reports/
│   │   ├── operations/
│   │   ├── support/
│   │   └── audit/
│   │
│   ├── gym/
│   │   ├── gym.module.ts
│   │   ├── onboarding/
│   │   ├── profile/
│   │   ├── configuration/
│   │   ├── access-control/
│   │   │   ├── roles/
│   │   │   ├── permissions/
│   │   │   ├── role-templates/
│   │   │   ├── role-assignments/
│   │   │   └── policies/
│   │   ├── staff/
│   │   ├── members/
│   │   │   ├── records/
│   │   │   ├── join-requests/
│   │   │   └── media/
│   │   ├── memberships/
│   │   │   ├── products/
│   │   │   ├── assignments/
│   │   │   ├── renewals/
│   │   │   ├── payments/
│   │   │   └── ledger/
│   │   ├── attendance/
│   │   ├── finance/
│   │   ├── leads/
│   │   ├── marketing/
│   │   ├── communications/
│   │   ├── member-support/
│   │   ├── website/
│   │   │   ├── domain-management/
│   │   │   ├── content-management/
│   │   │   └── media/
│   │   ├── analytics/
│   │   │   ├── dashboard/
│   │   │   └── reports/
│   │   └── audit/
│   │
│   ├── marketplace/
│   │   ├── marketplace.module.ts
│   │   ├── catalog/
│   │   ├── sellers/
│   │   ├── add-ons/
│   │   ├── inventory/
│   │   ├── reservations/
│   │   ├── payments/
│   │   ├── requests/
│   │   ├── complaints/
│   │   ├── compliance/
│   │   ├── support/
│   │   └── reporting/
│   │
│   ├── infrastructure/
│   │   ├── infrastructure.module.ts
│   │   ├── persistence/
│   │   │   └── prisma/
│   │   │       ├── prisma.module.ts
│   │   │       ├── prisma.service.ts
│   │   │       ├── prisma-error.ts
│   │   │       └── row-locks.ts
│   │   ├── storage/
│   │   ├── email/
│   │   ├── sms/
│   │   ├── jobs/
│   │   ├── telemetry/
│   │   ├── health/
│   │   └── distributed-locks/
│   │
│   └── shared/
│       ├── http/
│       │   ├── decorators/
│       │   ├── filters/
│       │   ├── interceptors/
│       │   ├── pipes/
│       │   └── pagination/
│       ├── contracts/
│       ├── errors/
│       └── testing/
│
├── test/
│   ├── e2e/
│   ├── fixtures/
│   ├── factories/
│   └── helpers/
│
├── .kiro/
│   └── specs/
├── scripts/
├── .github/
│   └── workflows/
├── AGENTS.md
├── AI_RULES.md
├── README.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── vitest.config.ts
```

## 6. Requirements

### 6.1 Domain ownership and module boundaries

**ARCH-001 — Business-domain organization**
Source code shall be organized under `identity/`, `platform/`, `gym/`, and `marketplace/` according to business ownership.

**ARCH-002 — NestJS module ownership**
Each independently meaningful business capability shall have a NestJS module. Parent modules may compose child modules, but must not become containers for unrelated business logic.

**ARCH-003 — Public module interfaces**
A NestJS module shall export only providers that other modules are intentionally allowed to consume. Internal services, repositories, entities, and implementation details shall remain private by default.

**ARCH-004 — No cross-domain private imports**
A domain shall not import another domain's internal file directly. Cross-domain use must go through an explicitly exported provider, a stable contract, or an event contract.

**ARCH-005 — No circular module dependencies**
The architecture shall not rely on NestJS `forwardRef()` as a normal way to connect business domains. A circular dependency shall trigger a boundary review and be resolved by moving ownership, introducing a narrow contract, or restructuring the workflow.

**ARCH-006 — One deployment unit**
The initial target shall remain one NestJS application and one deployment unit. The domain boundaries should make future extraction possible, but service extraction is not part of this requirement.

### 6.2 Internal module layering

Complex business modules shall use the following internal layers:

```text
capability-name/
├── capability-name.module.ts
├── presentation/
│   └── http/
│       ├── controllers/
│       ├── dto/
│       └── presenters/
├── application/
│   ├── use-cases/
│   ├── queries/
│   └── ports/
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── policies/
│   ├── rules/
│   └── errors/
└── infrastructure/
    └── persistence/
        ├── repositories/
        └── mappers/
```

**ARCH-007 — Presentation responsibility**
The presentation layer shall handle HTTP transport concerns: controllers, request DTO validation, response mapping, and HTTP-specific behavior. It shall not contain business workflows or direct Prisma queries.

**ARCH-008 — Application responsibility**
The application layer shall coordinate a business use case, enforce the required sequence of operations, and call domain behavior and infrastructure ports. Use-case classes shall be named after business actions, such as `assign-membership.use-case.ts`.

**ARCH-009 — Domain responsibility**
The domain layer shall contain business rules, invariants, state transitions, policies, and domain-specific errors. It shall not import NestJS decorators, Prisma types, HTTP DTOs, or infrastructure services.

**ARCH-010 — Infrastructure responsibility**
The module's infrastructure layer shall implement application ports and contain technical details such as Prisma queries, repository implementations, provider adapters, and mapping between persistence records and domain/application models.

**ARCH-011 — Pragmatic layering**
Simple CRUD capabilities may use a smaller structure, such as a controller, service, DTO, and tests. A complete Clean Architecture folder hierarchy shall be introduced only when the complexity or independent business rules justify it.

**ARCH-012 — Dependency direction**
Dependencies shall point inward:

- Presentation may depend on application contracts.
- Application may depend on domain code and its own ports.
- Domain shall not depend on application, presentation, NestJS, Prisma, or infrastructure.
- Infrastructure may depend on application ports and domain contracts to implement them.

### 6.3 Identity and account ownership

**ARCH-013 — Identity separation**
Authentication and account lifecycle shall live under `identity/`. Authentication shall not be owned by the platform or gym business domains.

**ARCH-014 — Authentication responsibility**
`identity/authentication/` shall own sign-in, registration where applicable, email verification, password recovery, credential verification, and authentication strategies.

**ARCH-015 — Account responsibility**
`identity/accounts/` shall own the platform user/account identity and account profile lifecycle. Business-specific staff, member, owner, and organization relationships shall remain in their respective business domains.

**ARCH-016 — Session responsibility**
`identity/sessions/` shall own session lifecycle and session-related persistence or token/session support where applicable.

### 6.4 Platform administration and gym operations

**ARCH-017 — Platform ownership**
`platform/` shall own SaaS-wide administration and platform-controlled capabilities, including organizations, platform access control, plans, subscriptions, platform billing, feature catalogues, gym entitlements, settings, operations, platform finance, platform support, and platform analytics.

**ARCH-018 — Gym ownership**
`gym/` shall own the operational lifecycle of a gym, including onboarding, profile, configuration, staff, gym access control, members, memberships, attendance, gym finance, leads, marketing, communications, website, member support, and gym analytics.

**ARCH-019 — Platform and gym finance separation**
Platform finance and gym finance shall be separate modules with separate application services and domain rules. A shared generic finance service shall not own both business workflows.

**ARCH-020 — Platform and gym reporting separation**
Platform dashboards/reports and gym dashboards/reports shall be separated according to data ownership and authorization context. They may reuse generic charting or formatting utilities, but not bypass domain access boundaries.

**ARCH-021 — Website consolidation**
Gym website domain management, content management, and media capabilities shall be grouped under `gym/website/`. The old `gym-website` and `websites` modules shall be reviewed and consolidated without losing existing domain and content behavior.

### 6.5 Membership and member separation

**ARCH-022 — Member identity separation**
`gym/members/` shall own member records, join requests, and member-related media. A member is a person associated with a gym; member identity shall not be conflated with a membership purchase or contract.

**ARCH-023 — Membership lifecycle ownership**
`gym/memberships/` shall own membership products, assignments, renewals, switches, payments, and membership financial history.

**ARCH-024 — Immutable payment history**
The existing membership ledger rule shall be preserved: each membership assignment, renewal, or switch that records a payment shall create a historical record containing the applicable plan/price snapshot, amount received, payment date, and payment method. Historical ledger entries shall not be silently edited or deleted. Any correction behavior must be explicit and audited.

**ARCH-025 — Membership transaction boundaries**
Operations that change membership state and create the corresponding financial ledger record shall use an appropriate database transaction so that partial updates cannot leave the membership and ledger inconsistent.

### 6.6 Authorization and feature entitlement boundaries

Authorization shall distinguish three separate questions:

1. Who is the caller? — Identity/authentication.
2. Is this capability enabled for this gym? — Platform feature entitlement.
3. Is this user allowed to perform this action in this gym? — Gym staff RBAC.

**ARCH-026 — Platform access control**
`platform/access-control/` shall own Super Admin roles, permissions, and policies governing actions inside the SaaS platform.

**ARCH-027 — Feature catalogue ownership**
`platform/feature-management/feature-catalog/` shall own the canonical definitions of available platform features and screens. A catalogue definition is not itself a gym's entitlement.

**ARCH-028 — Gym-specific feature entitlement**
`platform/feature-management/gym-feature-entitlements/` shall own the enabled/disabled state of a feature for an individual gym. Super Admin actions that grant, enable, disable, or configure a feature for a gym shall update that gym's entitlement, not an unscoped global enablement record.

**ARCH-029 — Gym-specific screen entitlement**
`platform/feature-management/screen-entitlements/` shall own screen-level availability for an individual gym where the product requires screen-level controls. Screen entitlements shall be scoped to the relevant gym and feature.

**ARCH-030 — Gym staff RBAC ownership**
`gym/access-control/` shall own gym roles, permissions, role templates, and policies. A Gym Owner shall be able to grant staff only permissions available within that gym and within the owner's authority.

**ARCH-031 — Tenant-scoped permission records**
Gym role assignments and permission configuration shall be scoped by `gymId`. A change made for Gym A shall not alter the effective permissions of Gym B.

**ARCH-032 — Separate entitlements from staff permissions**
A platform feature entitlement shall not automatically grant a staff member permission to use every action within that feature. Feature availability and staff authorization shall be checked independently.

**ARCH-033 — Authorization decision**
For a gym-scoped operation, access shall be allowed only when all required checks pass:

- The caller has a valid authenticated session.
- The target gym context is valid and the caller is authorized to act within that gym.
- The required feature/screen is enabled for that gym, where applicable.
- The caller's role has the required gym-specific permission, where applicable.
- Any additional business policy for the operation is satisfied.

A failed authentication check shall remain distinct from a permission or entitlement denial. Existing API error semantics shall be preserved unless a separately approved API change is made.

**ARCH-034 — Server-side enforcement**
Feature entitlements and staff permissions shall be enforced by backend guards/use cases or policy services. Hiding a navigation item or screen in a frontend is not authorization.

**ARCH-035 — Platform administration of entitlements**
Only appropriately authorized platform users shall be able to manage a gym's feature and screen entitlements. The platform permission to administer entitlements is distinct from the entitlement value itself.

**ARCH-036 — No role/feature coupling**
Platform feature-entitlement records shall not be stored as gym staff role permissions. Gym staff permission records shall not be used as the source of truth for a gym's subscription plan or product entitlement.

### 6.7 Marketplace ownership

**ARCH-037 — Marketplace domain ownership**
Marketplace functionality shall be grouped under `marketplace/`, not scattered among platform and gym modules merely because different actors use it.

**ARCH-038 — Marketplace capabilities**
The marketplace domain shall keep distinct capabilities for catalogue, sellers, add-ons, inventory, reservations, payments, requests, complaints, compliance, support, and reporting.

**ARCH-039 — Actor-specific interfaces**
Admin, owner, seller, and support HTTP controllers may expose different interfaces, but they shall call the appropriate marketplace application use cases. Controller type shall not define business ownership.

**ARCH-040 — Cross-domain collaboration**
When marketplace workflows require gym or platform information, they shall use an explicit public contract or application service rather than importing another domain's private Prisma repository.

### 6.8 Database and persistence

**ARCH-041 — One PostgreSQL database initially**
The restructuring shall continue to use the current PostgreSQL database. Separate databases per domain are not required.

**ARCH-042 — Central Prisma client infrastructure**
Prisma client configuration and shared database connectivity shall live under `infrastructure/persistence/prisma/`.

**ARCH-043 — Domain-owned queries**
Prisma queries and repository implementations shall live with the domain/capability that owns the data. A central Prisma service may expose the client, but shall not become a large service containing business queries for every domain.

**ARCH-044 — No cross-domain direct table access**
A domain shall not directly query another domain's tables as a shortcut to avoid an interface. Required data shall be obtained through an explicitly approved contract, read model, or integration query owned by the appropriate boundary.

**ARCH-045 — Transaction ownership**
A use case that changes multiple records within one domain shall own the transaction boundary or call a domain-specific transaction abstraction. Cross-domain workflows shall avoid hidden distributed transaction behavior.

**ARCH-046 — Migration history preservation**
Existing Prisma migration files and migration order shall remain intact during folder restructuring. File moves alone shall not create new migrations. New migrations shall be created only for intentional database schema changes.

**ARCH-047 — Persistence mapping**
Where domain entities or application models are used, Prisma records shall be mapped at the infrastructure boundary. Prisma-generated types shall not leak into the domain layer.

### 6.9 Infrastructure and shared code

**ARCH-048 — Infrastructure ownership**
`infrastructure/` shall contain reusable technical adapters and integrations, including Prisma connectivity, object storage, email, SMS, background jobs, telemetry, distributed locks, and health checks.

**ARCH-049 — Domain-specific adapters remain local**
A generic infrastructure client may be shared centrally, but a domain-specific repository, query, or mapper shall remain inside the owning domain's `infrastructure/` directory.

**ARCH-050 — Shared code restrictions**
`shared/` shall contain only functionality that is genuinely reusable across multiple domains and does not represent business ownership. A business-specific rule shall not be moved to `shared/` merely to make it accessible everywhere.

**ARCH-051 — No global business services**
Business services shall not be registered globally for convenience. Shared/global modules shall be limited to stable infrastructure or cross-cutting technical capabilities.

**ARCH-052 — Configuration ownership**
Environment parsing, configuration validation, and application-level configuration shall live under `config/`. Business modules shall consume typed configuration through explicit providers rather than reading environment variables directly throughout the codebase.

### 6.10 API, DTO, and naming conventions

**ARCH-053 — DTO location**
Request and response DTOs shall be located in the presentation layer of the owning capability. DTOs shall not be used as domain entities.

**ARCH-054 — Controller responsibility**
Controllers shall remain thin: validate/parse transport input, obtain authenticated context, call an application provider, and return an appropriate response. They shall not contain multi-step business workflows.

**ARCH-055 — Explicit naming**
Files shall use descriptive names that communicate their responsibility, for example:

- `assign-membership.use-case.ts`
- `membership.repository.ts`
- `prisma-membership.repository.ts`
- `membership.entity.ts`
- `membership-rules.ts`
- `assign-membership.dto.ts`

Avoid generic names such as `helper.ts`, `utils.ts`, or `common.service.ts` when a domain-specific name is possible.

**ARCH-056 — No unnecessary barrel exports**
Barrel files shall not be used to expose internal implementation details across domain boundaries. Public exports shall be deliberate and limited.

### 6.11 Testing and quality

**ARCH-057 — Unit-test proximity**
Unit tests shall be kept alongside the implementation they verify or in a clearly named local test directory within the capability.

**ARCH-058 — Domain rule tests**
Pure domain policies and rules shall be tested without starting a NestJS application or requiring a database wherever possible.

**ARCH-059 — Application use-case tests**
Use cases shall be tested with mocked/fake ports for success, validation failure, authorization failure where applicable, and persistence failure.

**ARCH-060 — Repository integration tests**
Prisma repository behavior and transaction-sensitive persistence behavior shall have integration coverage where correctness depends on PostgreSQL/Prisma semantics.

**ARCH-061 — Central E2E tests**
End-to-end tests shall remain under `test/e2e/`, with shared factories, fixtures, and test helpers under `test/`.

**ARCH-062 — Architecture checks**
The project shall add automated checks for forbidden cross-domain imports, circular dependencies, and disallowed dependency direction. The exact tool may be selected during implementation, but the rules must be executable in CI.

**ARCH-063 — Existing regression coverage**
Existing unit, property-based, and E2E tests shall continue to pass during migration. Tests shall not be deleted merely to make a folder move pass.

## 7. Standard Module Templates

### 7.1 Simple capability template

Use this for straightforward CRUD or low-complexity modules:

```text
settings/
├── settings.module.ts
├── settings.controller.ts
├── settings.service.ts
├── dto/
│   ├── update-settings.dto.ts
│   └── settings-response.dto.ts
└── settings.service.spec.ts
```

### 7.2 Complex capability template

Use this when a capability has substantial business rules, multiple workflows, or its own persistence boundary:

```text
memberships/
├── memberships.module.ts
├── presentation/
│   └── http/
│       ├── memberships.controller.ts
│       ├── membership-products.controller.ts
│       ├── dto/
│       └── presenters/
├── application/
│   ├── use-cases/
│   │   ├── assign-membership/
│   │   ├── renew-membership/
│   │   ├── switch-membership/
│   │   └── record-payment/
│   ├── queries/
│   └── ports/
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── policies/
│   ├── rules/
│   └── errors/
└── infrastructure/
    └── persistence/
        ├── repositories/
        └── mappers/
```

The architecture owner shall decide whether a capability uses the simple or complex template based on business complexity, not on a desire to make all folders look identical.

## 8. Existing Module Migration Map

This map identifies the intended destination for existing capabilities. It is a logical ownership map; implementation may require splitting a module or moving individual providers rather than moving a directory as-is.

| Existing source capability | Target location | Migration notes |
|---|---|---|
| `auth` | `identity/authentication` | Move authentication, credential, verification, and password-recovery behavior. |
| `users` | `identity/accounts` | Keep account identity here; move gym staff/member relationships to their business domains. |
| `organizations` | `platform/organizations` | Keep organization lifecycle and platform organization administration here. |
| `roles` platform functionality | `platform/access-control` | Separate platform roles and platform permissions from gym roles. |
| `platform-roles` | `platform/access-control/roles` | Merge only platform-specific role functionality. |
| `gym-permissions` | `platform/feature-management` | Split feature catalogue, per-gym feature entitlements, and screen entitlements according to ownership. |
| `modules` | `platform/feature-management/feature-catalog` | Own the canonical feature catalogue. |
| `plans` | `platform/subscriptions/plans` | Plan definitions and plan rules. |
| `subscriptions` | `platform/subscriptions/subscription-lifecycle` | Subscription state and lifecycle. |
| Subscription billing logic | `platform/subscriptions/billing` | Keep platform subscription billing separate from gym operational finance. |
| `platform-settings` | `platform/settings` | Platform-level configuration and policies. |
| `operations` | `platform/operations` | Platform operational workflows and snapshots. |
| `platform-finance.controller` and related logic | `platform/finance` | Split from gym finance. |
| Platform `dashboard` | `platform/analytics/dashboard` | Platform-wide metrics and dashboard queries. |
| Platform reports | `platform/analytics/reports` | Keep platform-wide reports here. |
| `gyms` | `gym/profile` and `gym/configuration` | Separate gym profile lifecycle from gym setup/configuration. |
| `owner-profiles` | `gym/profile` | Consolidate owner/gym profile behavior according to entity ownership. |
| `onboarding` | `gym/onboarding` | Gym onboarding workflow. |
| `staff` | `gym/staff` | Staff records and staff lifecycle. |
| `role-templates` | `gym/access-control/role-templates` | Gym staff role templates. |
| Gym roles and permissions | `gym/access-control` | Gym-specific role definitions, permission assignments, and policy checks. |
| `members` | `gym/members/records` | Member record lifecycle. |
| Member join-request behavior | `gym/members/join-requests` | A scan/request shall not create a member until approval workflow permits creation. |
| Member images/documents | `gym/members/media` | Keep member-specific media metadata and rules with members; use shared storage adapters for bytes. |
| Membership products | `gym/memberships/products` | Product/plan options sold by a gym. |
| Membership assignments/records | `gym/memberships/assignments` | Assignment and membership lifecycle records. |
| Membership renewal/switch logic | `gym/memberships/renewals` and relevant use cases | Preserve state transition rules. |
| Membership payment and ledger logic | `gym/memberships/payments` and `gym/memberships/ledger` | Preserve immutable payment history. |
| `attendance` | `gym/attendance` | Attendance and check-in workflows. |
| `gym-finance.controller` and related logic | `gym/finance` | Gym income, expenses, and financial records. |
| `gym-overview` | `gym/analytics/dashboard` | Gym-scoped dashboard queries. |
| Gym reports | `gym/analytics/reports` | Gym-scoped reporting. |
| `leads` | `gym/leads` | Gym lead lifecycle. |
| `marketing` | `gym/marketing` | Gym marketing workflows. |
| `communications` | `gym/communications` | Gym-owned message templates and communication workflows; provider adapters remain in infrastructure. |
| `gym-website` and `websites` | `gym/website` | Consolidate domain management, content management, and media. |
| `member-support` | `gym/member-support` | Support interactions for gym members. |
| `audit` | `platform/audit` and/or `gym/audit` | Split by event ownership and access scope; avoid duplicating the audit engine unnecessarily. |
| `support` | `platform/support` | Platform support case lifecycle. |
| `marketplace` and `marketplace-*` | `marketplace/*` | Split by catalogue, sellers, add-ons, inventory, reservations, payments, requests, complaints, compliance, support, and reporting. |
| `health` | `infrastructure/health` | Operational health endpoints and checks. |
| `common/constants` | Domain-owned constants or `shared/` | Move business-specific constants to their owner; retain only generic constants in shared. |
| `common/decorators` and `common/guards` | `shared/http` or owning domain | Generic transport/auth primitives may be shared; business policy guards should remain with their domain. |
| `common/filters` | `shared/http/filters` | Generic HTTP exception handling. |
| `common/validation` | `shared/` or owning domain | Generic validation may be shared; domain-specific validation stays local. |
| `infrastructure/database` | `infrastructure/persistence/prisma` | Keep Prisma client and generic database helpers here; domain repositories remain local. |
| `config` | `config/` | Retain application configuration and add typed environment validation if needed. |
| `.kiro/specs/` | `.kiro/specs/` | Preserve feature requirements/design/tasks; update references when source paths change. |
| `test/` | `test/` | Preserve E2E tests, helpers, fixtures, and factories. |

## 9. Cross-Domain Communication Requirements

**INT-001 — Explicit synchronous contracts**
When one domain requires an immediate result from another domain, it shall call an explicitly exported application provider or contract. It shall not call a private service or repository.

**INT-002 — Events for independent side effects**
Events may be used for independent reactions such as audit recording, analytics updates, or sending a confirmation message after a committed business action.

**INT-003 — Commit before publishing**
An event that represents a successful persisted business action shall not be published as successful before the relevant database transaction commits.

**INT-004 — Reliability for critical events**
In-memory events may be used for non-critical, same-process decoupling. Critical workflows that must survive process termination shall use a durable mechanism, such as a transactional outbox and background worker, when introduced. The architecture shall not claim an in-memory event is durable.

**INT-005 — No hidden cross-domain transaction**
A use case shall not silently coordinate writes to unrelated domains through private repositories. Cross-domain workflow ownership and failure behavior must be explicit.

## 10. Multi-Tenancy and Data Isolation Requirements

**TEN-001 — Explicit gym context**
Every gym-owned operation shall resolve and validate the target `gymId` from trusted authenticated/request context. The backend shall not trust a client-supplied gym identifier without authorization checks.

**TEN-002 — Query scoping**
Gym-owned reads and writes shall include the correct gym scope. Repository methods should make the scope visible in their arguments and implementation.

**TEN-003 — Cross-gym isolation**
A user authorized in one gym shall not access or modify another gym's data unless an explicit platform-level permission and use case allows it.

**TEN-004 — Permission isolation**
Gym roles, role assignments, and staff permissions shall be scoped to a gym. Permission changes for one gym must not change another gym's staff authorization.

**TEN-005 — Entitlement isolation**
Feature and screen entitlements shall be evaluated for the target gym. A platform-wide feature catalogue may be shared, but the entitlement decision shall be gym-specific.

**TEN-006 — Isolation tests**
Tests shall prove that Gym A cannot read or mutate Gym B's member, staff, membership, attendance, finance, or permission data through gym-scoped endpoints.

## 11. Security and Audit Requirements

1. Authentication shall be performed before authorization checks that require a caller identity.
2. Platform administration permissions and gym staff permissions shall use separate ownership and policy paths.
3. Entitlement management shall be restricted to authorized platform actors.
4. Staff permission assignment shall be restricted to authorized gym actors and must not allow privilege escalation beyond the assigning actor's authority.
5. Sensitive operations such as role changes, entitlement changes, membership financial adjustments, and marketplace payment verification shall be auditable.
6. Secrets and provider credentials shall be loaded through validated configuration and shall not be committed to source control.
7. Logs shall not expose passwords, verification secrets, access tokens, or unnecessary personal data.
8. Existing 401/403 behavior and authorization regression tests shall be preserved during the migration unless a separate API/security decision approves a change.

## 12. Migration Plan

Migration shall be incremental, behavior-preserving, and performed in small reviewable changes.

### Phase 0 — Baseline and inventory

- Confirm the current source tree, module imports/exports, providers, controllers, Prisma models, and tests.
- Record the existing API routes and authorization behavior for modules being moved.
- Identify current cross-module imports and circular dependencies.
- Run the existing type check, lint, unit tests, and E2E tests to establish a baseline.

### Phase 1 — Establish architecture foundations

- Create the target top-level directories and root composition modules.
- Establish naming and module export conventions.
- Move generic HTTP utilities to `shared/http` only when they are truly generic.
- Move Prisma client setup to `infrastructure/persistence/prisma`.
- Add architecture boundary checks to CI.
- Do not change database schema in this phase.

### Phase 2 — Identity and authorization boundaries

- Move authentication and account lifecycle into `identity/`.
- Separate platform roles/permissions from gym roles/permissions.
- Separate platform feature catalogue and per-gym feature/screen entitlements from staff RBAC.
- Preserve existing guard semantics and API error responses.
- Add tenant-isolation and privilege-escalation tests.

### Phase 3 — Gym core domains

- Separate gym profile, configuration, onboarding, and staff.
- Separate members from memberships.
- Move membership products, assignments, renewals, payments, and ledger behavior to `gym/memberships/`.
- Move attendance and gym finance into their own domains.
- Verify membership transaction and immutable-ledger behavior.

### Phase 4 — Platform domains

- Move organizations, subscriptions, plans, settings, operations, platform finance, support, audit, and analytics.
- Separate platform dashboards/reports from gym dashboards/reports.
- Verify subscription lifecycle and plan entitlement behavior.

### Phase 5 — Website, communication, and marketplace domains

- Consolidate gym website functionality.
- Organize gym communication and marketing workflows.
- Organize marketplace capabilities by their business responsibility.
- Verify marketplace authorization, reservations, inventory, and payment workflows.

### Phase 6 — Remove legacy structure and enforce boundaries

- Remove obsolete module directories and duplicate providers after all callers have moved.
- Remove temporary compatibility exports.
- Update documentation, specs, imports, and architecture diagrams.
- Require boundary checks and the full test suite in CI.

### Migration safety rules

- Move one business capability at a time.
- Preserve route paths, request/response contracts, status codes, and database semantics unless explicitly approved otherwise.
- Avoid combining file moves with unrelated business-rule changes.
- Keep each migration change small enough to review and roll back.
- Do not delete old tests until equivalent or stronger tests exist in the new location.
- Do not modify Prisma migration history as a consequence of source-code moves.

## 13. Non-Functional Requirements

**NFR-001 — Maintainability**
A developer should be able to identify the owning business domain of a file from its source path without searching the entire repository.

**NFR-002 — Testability**
Domain rules must be testable without bootstrapping NestJS or connecting to PostgreSQL wherever practical.

**NFR-003 — Performance**
The folder restructuring shall not add unnecessary network calls, database round trips, or runtime indirection. Repository abstractions must not create avoidable query overhead.

**NFR-004 — Reliability**
State-changing use cases involving multiple related writes shall use appropriate transactions and preserve existing consistency guarantees.

**NFR-005 — Security**
All gym-scoped reads and writes shall enforce tenant isolation and applicable entitlement/RBAC checks on the server.

**NFR-006 — Observability**
Logging, telemetry, and health checks shall remain available after migration. Business modules may emit structured domain/application telemetry without owning provider-specific telemetry setup.

**NFR-007 — Compatibility**
The application shall continue to build and run using the existing supported Node.js, NestJS, TypeScript, Prisma, and pnpm configuration. Dependency upgrades are outside the scope of a pure folder migration.

**NFR-008 — Deployment compatibility**
The new structure shall remain compatible with the current deployment workflow and build output.

**NFR-009 — Simplicity**
Abstractions shall be introduced to enforce a real boundary or simplify a real business workflow. Empty layers and pass-through classes shall be avoided.

## 14. Acceptance Criteria

The restructuring is considered complete when all of the following are true:

- [ ] Source code is grouped under the agreed `identity/`, `platform/`, `gym/`, `marketplace/`, `infrastructure/`, and `shared/` boundaries.
- [ ] Every business capability has an identified owning domain.
- [ ] Platform roles/permissions and gym staff roles/permissions are separate.
- [ ] Platform feature catalogue, gym-specific feature entitlements, and screen entitlements are separate from staff RBAC.
- [ ] Super Admin entitlement changes affect only the selected gym unless an explicitly documented bulk operation is invoked.
- [ ] Gym Owner staff permission changes affect only that gym.
- [ ] A gym feature being enabled does not automatically grant every staff member permission to use all actions in that feature.
- [ ] Gym finance and platform finance have separate ownership and services.
- [ ] Member records and membership lifecycle/ledger have separate ownership.
- [ ] Gym website content/domain management is consolidated under one gym website domain.
- [ ] Platform and gym analytics/reporting are separated by data ownership.
- [ ] Complex modules follow the agreed dependency direction; simple modules are not over-engineered.
- [ ] Cross-domain dependencies use explicit module exports/contracts or documented event contracts.
- [ ] There are no unresolved circular module dependencies or forbidden cross-domain private imports.
- [ ] Gym-scoped operations validate and enforce the correct `gymId`.
- [ ] Prisma client setup is centralized while domain-specific queries remain with their owning domains.
- [ ] Existing Prisma migration history is preserved.
- [ ] Existing API behavior remains compatible unless a change is explicitly approved.
- [ ] Unit, property-based, integration, and E2E tests pass.
- [ ] Automated architecture checks run in CI.
- [ ] Deployment succeeds using the current deployment workflow.
- [ ] Documentation and `.kiro/specs/` references point to the new source paths.

## 15. Decisions to Confirm During Implementation

The following details require validation against the actual Prisma schema and current API implementation before coding. They should not be guessed during a folder move:

1. Whether `users` is a global account table with separate gym/platform membership relations, or whether some current user records are domain-specific.
2. Exact ownership of organization records versus gym profile records and their relationship.
3. Whether platform and gym audit events use one physical audit store with separate scopes or separate persistence models.
4. Whether marketplace is operated as a platform-owned domain, a gym-facing domain, or both through separate actor interfaces.
5. Which current permission names correspond to feature availability, screen availability, platform administration, and gym staff actions.
6. Which cross-domain workflows require synchronous behavior and which can safely use asynchronous events.
7. Whether critical notifications and marketplace workflows need a transactional outbox in the current deployment model.

These decisions must be documented before changing the related database model or externally visible behavior.

## 16. Definition of Done

A capability is considered migrated when:

1. Its files are located under the correct owning domain.
2. Its NestJS module exposes only the intended public providers.
3. Its controllers do not contain business workflows or direct Prisma access.
4. Its business rules are owned by the domain and application layers as appropriate.
5. Its persistence implementation is owned by the capability.
6. Cross-domain calls use explicit contracts or documented events.
7. Tenant and authorization checks are preserved and tested.
8. Existing API and database behavior is verified.
9. Unit/integration/E2E coverage is passing.
10. No obsolete implementation or duplicate provider remains in the old location.

## 17. Architectural Reference Principles

The implementation should use these principles as guidance:

- NestJS feature modules with explicit imports and exports.
- Domain-driven design bounded contexts to establish ownership.
- Clean/Hexagonal Architecture selectively for complex business capabilities.
- Pragmatic modular-monolith boundaries rather than premature microservices.
- CQRS only for workflows where separate command/query models provide a measurable benefit.
- Events for decoupled side effects, with durable delivery for critical workflows.
- Tenant isolation and authorization enforced by the backend, not only by frontend visibility.

The architecture shall be judged by enforceable boundaries, clear ownership, preserved behavior, and testability—not by the number of folders or classes created.
