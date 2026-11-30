# Gym SaaS — AI Development Rules

## 1. Purpose

This file defines mandatory rules for AI-assisted development of the Gym SaaS Phase 1 backend.

The AI MUST follow:

1. The Requirements Document.
2. This AI_RULES.md file.
3. The existing project architecture.
4. Existing code conventions.
5. Existing database schema and migrations.

The AI MUST NOT invent business requirements.

If the Requirements Document and existing code conflict, STOP and report the conflict before making a destructive change.

---

# 2. Source of Truth

## Priority Order

When implementing functionality, use this priority:

1. Explicit user instruction in the current task
2. Phase 1 Requirements Document
3. `AI_RULES.md`
4. Existing architecture and code
5. Existing tests
6. General engineering best practices

General knowledge MUST NOT override an explicit Phase 1 requirement.

---

# 3. Anti-Hallucination Rules

## 3.1 Never Invent Requirements

The AI MUST NOT introduce functionality that is not required.

Do NOT automatically add:

- subscriptions
- payments
- Razorpay
- UPI
- invoices
- attendance
- member management
- staff management
- diet plans
- workout plans
- notifications
- WhatsApp integration
- SMS
- email campaigns
- analytics beyond Phase 1
- gym branches
- multi-gym ownership
- commissions
- revenue sharing
- coupons
- referral systems
- file storage
- cloud storage
- AI features
- reports
- audit systems
- chat
- mobile-specific functionality

unless explicitly requested later.

Phase 2 adds manual subscriptions as defined in §63. Payment gateways, including Razorpay and UPI, invoices, and coupons stay excluded.

Phase 3 adds member records and memberships as defined in §64. Attendance, QR check-in, and Super_Admin monitoring stay excluded.

Phase 4 adds staff accounts, role templates, and a staff audit log as defined in §65. Attendance, QR check-in, branches, and Super_Admin monitoring stay excluded.

Phase 5 adds finance and billing as defined in §66. Payment gateways, bank payouts, PDF invoices, and invoice emails stay excluded.

Phase 6 adds stored messages and retention reminders as defined in §67. WhatsApp, SMS, and push providers, and scheduled jobs, stay excluded.

Gym profile fields are defined in §68. File upload and image storage stay excluded.

---

# 4. Phase 1 Scope

Phase 1 contains only:

- Super_Admin
- Gym_Owner
- User_Account
- Role
- Permission
- Owner_Profile
- Gym
- Platform_Stats
- Authentication
- Authorization
- Gym setup
- Gym approval
- User administration
- Dashboard

Staff accounts and member accounts are OUT OF SCOPE for Phase 1. Members are defined in §64. Staff accounts are defined in §65. Finance is defined in §66. Communication is defined in §67.

---

# 5. Current Architecture

The backend MUST follow this structure:

```text
src/
  main.ts
  app.module.ts

  common/
    constants/
    decorators/
    filters/
    guards/
    interceptors/
    interfaces/
    pipes/

  config/
    configuration.ts

  infrastructure/
    database/

  modules/
    auth/
    users/
    roles/
    owner-profiles/
    gyms/
    dashboard/
    plans/
    subscriptions/
    members/
    staff/
    finance/
    communications/
    health/

test/
  app.e2e-spec.ts
```

Do not create random top-level folders.

Do not create duplicate architecture such as:

```text
src/services/
src/controllers/
src/repositories/
src/utils/
src/helpers/
```

unless the project architecture is explicitly changed.

---

# 6. Module Boundaries

## auth

Responsible for:

- registration
- sign-in
- authentication strategies
- authentication DTOs
- session/token creation

Auth MUST NOT contain Gym business logic.

---

## users

Responsible for:

- User_Account
- user lookup
- user listing
- role assignment

Users MUST NOT directly implement Gym setup logic.

---

## roles

Responsible for:

- Role
- Permission
- role creation
- permission state
- role listing
- permission validation

Permissions MUST NOT be hardcoded independently inside every controller.

---

## owner-profiles

Responsible for:

- Owner_Profile creation/update
- Owner_Profile retrieval

---

## gyms

Responsible for:

- Gym creation
- Gym profile
- Gym setup
- Gym status
- setup completion
- pending gyms
- gym activation

---

## dashboard

Responsible for:

- Platform_Stats
- dashboard read operations
- the Super Admin operations read in §69

Dashboard MUST NOT become a general analytics module. It MUST NOT report revenue.

---

## health

Responsible only for health/readiness checks.

---

# 7. app.module.ts Rule

`app.module.ts` is the composition root only.

It SHOULD:

- import modules
- configure global infrastructure
- configure global guards/interceptors/filters where required

It MUST NOT contain:

- business logic
- Gym logic
- authentication logic
- database queries
- role logic
- permission logic

---

# 8. common/ Rule

`common/` contains reusable technical components only.

Allowed:

- decorators
- guards
- filters
- interceptors
- pipes
- interfaces
- constants

Do NOT place business services inside `common/`.

Bad:

```text
common/services/gym.service.ts
```

Good:

```text
modules/gyms/gyms.service.ts
```

---

# 9. Authentication Rules

## Registration

Registration creates:

```text
User_Account
  └── Role = Gym_Owner
```

Registration MUST NOT:

- create a Gym
- create Owner_Profile
- create an Authenticated_Session

The password MUST only be stored as a one-way verification value.

The password or password hash MUST NEVER be returned in an API response.

---

# 10. Sign-In Rules

There is ONE sign-in flow for:

- Super_Admin
- Gym_Owner

Do NOT create:

```text
/admin/login
/owner/login
```

unless explicitly required.

Use one authentication action.

A successful sign-in creates an Authenticated_Session identifying the User_Account.

Authentication MUST NOT depend on permissions.

A user can sign in even when a permission is disabled.

---

# 11. Password Security

Never store plaintext passwords.

Never return:

```json
{
  "password": "...",
  "passwordHash": "..."
}
```

Use a proper password hashing/verification mechanism.

Never log:

- password
- password hash
- JWT secret
- authentication token
- sensitive credentials

---

# 12. Email Rules

Follow the exact Phase 1 Requirements Document.

Do not silently change email semantics.

The requirements specify:

- trim only leading/trailing spaces, tabs, carriage returns and line feeds
- 3–254 characters after trimming
- exactly one `@`
- at least one character before `@`
- at least one character after `@`
- no whitespace characters remaining
- ASCII A-Z/a-z comparisons are case-insensitive for uniqueness
- other characters are compared exactly
- stored email preserves submitted letter case after trimming

Do not introduce additional email normalization unless explicitly requested.

---

# 13. Role Rules

Phase 1 starts with exactly:

```text
Super_Admin
Gym_Owner
```

Do not rename them.

Do not silently create:

```text
Admin
Staff
Manager
Member
Trainer
Accountant
```

---

# 14. Permission Rules

The complete Phase 1 permission set is:

```text
view_dashboard
manage_users
manage_roles
review_gyms
create_gym
manage_owner_profile
manage_gym_setup
```

Do not invent additional permissions.

Every protected action MUST map to the appropriate permission.

---

# 15. Default Permission Rules

## Super_Admin

Default enabled:

```text
view_dashboard
manage_users
manage_roles
review_gyms
```

Default disabled:

```text
create_gym
manage_owner_profile
manage_gym_setup
```

The following four permissions MUST remain enabled on Super_Admin:

```text
view_dashboard
manage_users
manage_roles
review_gyms
```

They cannot be disabled by the Phase 1 role-management operation.

---

## Gym_Owner

Default enabled:

```text
create_gym
manage_owner_profile
manage_gym_setup
```

Default disabled:

```text
view_dashboard
manage_users
manage_roles
review_gyms
```

---

# 16. Authorization Rules

Authentication and authorization are different.

Authentication:

```text
Who are you?
```

Authorization:

```text
Are you allowed to perform this action?
```

Every protected action MUST perform both checks.

Expected flow:

```text
Request
  ↓
Authentication
  ↓
Current User
  ↓
Current Role
  ↓
Permission
  ↓
Controller
  ↓
Service
```

---

# 17. Permission Evaluation

Permission state MUST be evaluated from the current saved Role state.

Do NOT permanently cache permissions inside a JWT unless explicitly designed to support permission changes.

If a permission changes after a session starts, subsequent requests MUST use the newly saved permission state.

---

# 18. Protected Actions

Use this mapping:

```text
Dashboard read
→ view_dashboard

User list
→ manage_users

Role assignment
→ manage_users

Role creation
→ manage_roles

Role list
→ manage_roles

Permission changes
→ manage_roles

Pending Gym list
→ review_gyms

Gym activation
→ review_gyms

Gym creation
→ create_gym

Owner_Profile read
→ manage_owner_profile

Owner_Profile update
→ manage_owner_profile

Own Gym read
→ manage_gym_setup

Gym profile update
→ manage_gym_setup

Basic setup update
→ manage_gym_setup

Setup completion
→ manage_gym_setup
```

---

# 19. Gym Ownership Rule

Phase 1 allows:

```text
One Gym_Owner
    ↓
Maximum one Gym
```

A Gym_Owner MUST NOT create a second Gym.

Do not implement multi-gym ownership unless explicitly requested.

---

# 20. Gym Status State Machine

Allowed states:

```text
setup_in_progress
        ↓
     pending
        ↓
      active
```

Allowed transitions:

```text
setup_in_progress → pending
pending → active
```

No other transitions are allowed in Phase 1. Section 70 adds `inactive`, `suspended`, and `archived`, and only the transitions listed there.

Do NOT implement:

```text
active → pending
active → suspended
pending → rejected
active → inactive
setup_in_progress → active
```

unless explicitly requested.

---

# 21. Gym Creation

Gym creation:

```text
Authenticated Gym_Owner
        ↓
Permission: create_gym
        ↓
Create Gym
        ↓
status = setup_in_progress
```

Creating a Gym MUST NOT automatically:

- activate the Gym
- make it pending
- create a second Gym
- create members
- create staff

---

# 22. Gym Setup

Setup fields are:

```text
Gym_Name
address
contact
timing
Logo_Value
```

Do not create additional mandatory fields.

Do not silently add:

```text
GST
PAN
latitude
longitude
website
Instagram
ownerName
capacity
registrationNumber
```

unless explicitly requested.

---

# 23. Setup Completion

Setup completion is allowed only when all required setup fields are present and non-empty:

```text
Gym_Name
address
contact
timing
Logo_Value
```

Then:

```text
setup_in_progress
        ↓
pending
```

Setup completion MUST NOT activate the Gym.

---

# 24. Gym Approval

Only a Super_Admin with:

```text
review_gyms
```

enabled can activate a pending Gym.

Activation:

```text
pending
   ↓
active
```

Activation MUST NOT modify:

- Gym_Name
- address
- contact
- timing
- Logo_Value
- Gym_Owner

---

# 25. Pending Gym Rule

A pending Gym remains:

```text
pending
```

until explicitly activated by an authorized Super_Admin.

Do not automatically activate pending Gyms.

---

# 26. Owner Profile

Owner_Profile contains only:

```text
displayName
contact
```

One Gym_Owner has one Owner_Profile.

Do not add:

- avatar
- bio
- address
- GST
- PAN
- date of birth
- bank account
- social links

unless explicitly requested.

---

# 27. Database Rules

Prisma is the database access layer.

Prisma Client belongs under:

```text
src/infrastructure/database/
```

Database access MUST NOT be performed directly inside controllers.

Bad:

```text
Controller
  ↓
Prisma query
```

Good:

```text
Controller
  ↓
Service
  ↓
Prisma / Repository layer
  ↓
Database
```

---

# 28. Database Integrity

Business invariants SHOULD be enforced at the database level where possible.

Examples:

- unique User email identity
- one Gym per Gym_Owner
- valid Role references
- valid Gym status values

Do not rely only on frontend validation.

---

# 29. DTO Rules

Every external request MUST be validated through DTOs.

Do not trust request bodies.

DTOs MUST define:

- required fields
- optional fields
- type validation
- length validation
- allowed values

Do not put database queries inside DTOs.

Do not put business logic inside DTOs.

---

# 30. Controller Rules

Controllers should be thin.

Controller responsibilities:

1. Receive request.
2. Validate DTO.
3. Read authenticated user.
4. Call service.
5. Return response.

Controllers MUST NOT contain complex business rules.

Bad:

```text
if gym.status === ...
if owner.hasGym === ...
prisma.gym.find...
```

Move business logic into services.

---

# 31. Service Rules

Services contain business rules.

Examples:

```text
GymService
RoleService
UserService
AuthService
OwnerProfileService
DashboardService
```

Services MUST enforce Phase 1 invariants.

---

# 32. Response Rules

Never return sensitive fields.

Never expose:

```text
passwordHash
JWT secret
internal authentication data
database credentials
```

Responses should contain only fields required by the API contract.

Do not expose entire Prisma entities by default.

Prefer explicit response DTOs.

---

# 33. Error Handling

Use consistent HTTP errors.

Examples:

```text
400 Bad Request
401 Unauthorized
403 Forbidden
404 Not Found
409 Conflict
```

Use:

```text
401
```

when authentication is missing/invalid.

Use:

```text
403
```

when authentication exists but permission is disabled.

Use:

```text
409
```

for conflicts such as duplicate account/Gym creation where appropriate.

Do not expose internal stack traces to clients.

---

# 34. Security Rules

Never commit:

```text
.env
JWT secrets
database passwords
production credentials
API keys
private keys
```

Use configuration/environment variables.

Configuration MUST be centralized.

Example:

```text
config/configuration.ts
```

---

# 35. Configuration Rules

The configured initial Super_Admin must come from configuration.

Required configuration includes:

```text
port
database
JWT configuration
initial Super_Admin email
initial Super_Admin password
```

Do not hardcode the initial Super_Admin password in application source code.

---

# 36. Seed / Initialization Rules

The platform must start with one initial Super_Admin.

Initialization MUST be idempotent.

Running initialization twice MUST NOT create duplicate Super_Admin accounts.

---

# 37. API Design Rules

Use REST-style endpoints.

Keep endpoint naming consistent.

Prefer:

```text
POST   /auth/register
POST   /auth/sign-in

GET    /users
PUT    /users/:id/role

GET    /roles
POST   /roles
PUT    /roles/:id/permissions

GET    /owner-profile
PUT    /owner-profile

POST   /gyms
GET    /gyms/me
PUT    /gyms/me/profile
PUT    /gyms/me/setup
POST   /gyms/me/complete-setup

GET    /gyms/pending
POST   /gyms/:id/activate

GET    /dashboard
```

These endpoint names are architectural suggestions, NOT additional requirements.

If the existing API contract specifies different routes, follow the existing contract.

---

# 38. No Frontend Assumptions

The backend MUST NOT assume:

- React
- Next.js
- mobile app
- browser storage
- localStorage
- frontend validation
- specific UI

The backend API must enforce its own rules.

---

# 39. No Business Logic in Guards

Guards should answer questions such as:

```text
Is the user authenticated?
Does the current role have this permission?
```

Guards MUST NOT perform complex Gym business operations.

---

# 40. Decorator Rules

Reusable decorators may include:

```text
@Public()
@CurrentUser()
@RequirePermission(...)
```

Do not create decorators for every individual business action.

Prefer reusable authorization abstractions.

---

# 41. Logging Rules

Logs MUST NOT contain:

- passwords
- password hashes
- JWTs
- secrets
- authorization headers
- sensitive user credentials

Useful operational information may include:

```text
request id
route
status code
duration
error type
```

Avoid excessive logging.

---

# 42. Testing Rules

Every Phase 1 business rule should have tests.

Minimum test coverage should include:

## Authentication

- valid registration
- duplicate email
- invalid email
- invalid password
- valid sign-in
- invalid credentials
- missing credentials

## Owner Profile

- create profile
- update profile
- read profile
- invalid profile

## Gym

- create first Gym
- prevent second Gym
- update setup
- read own Gym
- prevent access to another owner's Gym
- prevent setup update after pending
- prevent setup update after active

## Setup

- incomplete setup cannot complete
- complete setup becomes pending
- pending cannot complete again
- active cannot complete

## Approval

- Super_Admin can view pending Gyms
- authorized Super_Admin can activate
- non-authorized user cannot activate
- setup_in_progress cannot activate
- active cannot activate again

## Roles

- default roles exist
- create role
- duplicate role rejected
- permission update
- invalid permission rejected
- protected Super_Admin permissions cannot be disabled

## Authorization

- unauthenticated request rejected
- disabled permission rejected
- enabled permission allowed
- permission changes affect subsequent requests

---

# 43. Test First for Business Changes

Before changing business logic:

1. Identify the requirement.
2. Identify affected module.
3. Identify affected tests.
4. Update/add tests.
5. Implement the change.
6. Run tests.
7. Verify no unrelated behavior changed.

---

# 44. Migration Rules

Never modify an existing migration that has already been applied.

Create a new migration for schema changes.

Never delete production data as part of normal development.

Never silently change existing data semantics.

---

# 45. Dependency Rules

Before adding a package, ask:

1. Is it actually required?
2. Does NestJS/Node/Prisma already provide the capability?
3. Does the package introduce unnecessary complexity?
4. Is the package maintained?
5. Does it affect security?

Do not add dependencies merely for convenience.

---

# 46. Naming Rules

Use consistent naming.

Classes:

```text
AuthService
UsersService
RolesService
GymsService
DashboardService
```

DTOs:

```text
RegisterDto
SignInDto
CreateRoleDto
UpdatePermissionDto
CreateOwnerProfileDto
UpdateGymSetupDto
```

Enums:

```text
GymStatus
Permission
RoleName
```

Database naming should remain consistent with Prisma conventions.

Do not randomly mix:

```text
gym_status
gymStatus
GymStatus
```

across the same layer without a deliberate mapping.

---

# 47. No Duplicate Logic

Do not duplicate authorization checks in every service.

Do not duplicate email validation.

Do not duplicate Gym ownership checks.

Do not duplicate permission names.

Create reusable abstractions where appropriate.

---

# 48. No Premature Abstraction

Do not create generic frameworks for functionality that Phase 1 does not need.

Avoid unnecessary:

```text
BaseService
BaseController
GenericCrudService
GenericRepositoryFactory
GenericBusinessEngine
```

unless there is a demonstrated need.

Simple code is preferred.

---

# 49. Do Not Over-Engineer Phase 1

The goal is:

```text
Correct
Secure
Testable
Maintainable
Simple
```

NOT:

```text
Maximum abstraction
Maximum microservices
Maximum dependencies
Maximum architecture
```

Keep Phase 1 as a modular monolith unless explicitly instructed otherwise.

---

# 50. No Microservices

Do not split Phase 1 into:

```text
auth-service
gym-service
user-service
role-service
dashboard-service
```

The Phase 1 backend should remain one application.

Modules provide separation.

---

# 51. Transaction Rules

Use database transactions when multiple related database changes must succeed or fail together.

Examples:

- role assignment with related permission operations
- Gym creation with required relationships
- initialization of required platform records

Do not use transactions unnecessarily for simple reads.

---

# 52. Ownership Security

A Gym_Owner may access only their own Gym.

Never trust:

```text
gymId
ownerId
userId
```

from the request body when the identity can be obtained from the authenticated session.

Prefer:

```text
Authenticated User
        ↓
User ID
        ↓
Owned Gym
```

---

# 53. Never Trust Client-Supplied Role

Registration MUST always create:

```text
Gym_Owner
```

The client MUST NOT be able to register as:

```text
Super_Admin
```

Do not accept:

```json
{
  "role": "Super_Admin"
}
```

as a mechanism for privilege escalation.

---

# 54. Never Trust Client-Supplied Owner ID

For Gym_Owner operations, determine the owner from the authenticated session.

Do not allow:

```json
{
  "ownerId": "another-user"
}
```

to override the authenticated owner.

---

# 55. Requirement Traceability

When implementing a feature, identify the requirement it satisfies.

Example:

```text
Feature:
Gym activation

Requirement:
Requirement 7

Permission:
review_gyms

State transition:
pending → active
```

If a feature cannot be mapped to a Phase 1 requirement, treat it as a new requirement and ask for confirmation.

---

# 56. Before Coding

Before writing code, the AI MUST determine:

```text
1. Which requirement is being implemented?
2. Which module owns the behavior?
3. Which permission controls it?
4. Which database entities are affected?
5. Which state transitions are allowed?
6. What validation is required?
7. What existing tests could be affected?
8. Does the request introduce a new requirement?
```

If any answer is unclear and cannot be safely inferred from the Requirements Document, ASK instead of guessing.

---

# 57. Before Modifying Existing Code

The AI MUST inspect:

```text
relevant module
related service
related controller
DTOs
guards
database schema
existing tests
configuration
```

Do not overwrite existing implementation blindly.

---

# 58. After Coding

The AI MUST verify:

```text
TypeScript compilation
Lint
Unit tests
E2E tests
Prisma schema/migration validity
No accidental API changes
No sensitive data exposure
No functionality outside Phase 1, §63, §64, §65, §66, §67, and §68
```

---

# 59. Change Summary

For every meaningful implementation change, report:

```text
Requirement:
<requirement>

Files changed:
<files>

Behavior added:
<behavior>

Tests added/updated:
<tests>

Database changes:
<yes/no>

API changes:
<yes/no>

Potential breaking changes:
<none/details>
```

---

# 60. Stop Conditions

The AI MUST STOP and ask for clarification when:

- requirements contradict each other
- an important business rule is missing
- a new role is requested but its permissions are undefined
- a new Gym status is needed
- a new permission is needed
- multiple Gyms per owner are requested
- members or staff beyond §64 and §65 are requested
- payment functionality beyond §66 is requested
- a database migration would destroy or reinterpret existing data
- an API contract is unclear
- authentication behavior is unclear
- security implications are unclear

Do not fill these gaps with assumptions.

---

# 61. Phase Boundary

If the user requests functionality outside Phase 1:

1. Identify it as outside current scope.
2. Do not implement it silently.
3. Ask whether the requirement should be added to a future phase.
4. Keep Phase 1 code isolated from future functionality.

Example:

```text
User asks:
"Add member attendance."

AI response:
"Attendance is outside Phase 1. Should I define it as a Phase 2 requirement?"
```

---

# 62. Final Rule

The AI is an implementation assistant, not a product decision maker.

When requirements are explicit:

```text
FOLLOW THEM EXACTLY.
```

When requirements are missing:

```text
ASK.
```

When requirements conflict:

```text
STOP AND REPORT.
```

When functionality is outside Phase 1:

```text
DO NOT IMPLEMENT WITHOUT CONFIRMATION.
```

When security and business requirements conflict:

```text
DO NOT WEAKEN SECURITY TO MAKE THE FEATURE WORK.
```

The objective is to implement the specified Gym SaaS Phase 1 accurately without inventing product behavior.

---

# 63. Phase 2: Plan + Subscription Engine

The user confirmed Phase 2 on 2026-11-22. Its source of truth is `.kiro/specs/plan-subscription-engine/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 62 still apply. Where they list only Phase 1 items, this section adds to them.

## 63.1 Phase 2 adds only

- Plan: a configurable catalog. `basic`, `pro`, and `enterprise` are seeded inactive with price 0, trial 0, no feature flags, and every limit 0.
- Subscription: belongs to one Gym, started by a trial or by manual payment.
- Entitlements read.
- The modules `src/modules/plans/` and `src/modules/subscriptions/`.

## 63.2 Phase 2 still excludes

- payment gateways, including Razorpay, UPI, and Stripe
- invoices, receipts, refunds, and proration
- coupons and add-ons
- cancellation
- yearly prices and currencies other than INR
- enforcement of any plan limit or feature flag
- scheduled jobs and notifications
- any change to Platform_Stats
- any change to Gym_Status or its transitions (§20)

## 63.3 Permissions

The complete permission set is the seven Phase 1 names in §14 plus:

```text
view_plans
manage_plans
manage_subscriptions
manage_gym_subscription
```

Defaults:

| Permission | Super_Admin | Gym_Owner | Other roles |
| --- | --- | --- | --- |
| `view_plans` | disabled | enabled | disabled |
| `manage_plans` | enabled, locked | disabled | disabled |
| `manage_subscriptions` | enabled, locked | disabled | disabled |
| `manage_gym_subscription` | disabled | enabled | disabled |

`manage_plans` and `manage_subscriptions` cannot be disabled on Super_Admin, in addition to the four permissions locked in §15.

## 63.4 Protected actions

```text
Available plan list
→ view_plans

Full plan list, plan creation, plan update
→ manage_plans

Subscription list, mark paid
→ manage_subscriptions

Own subscription read, entitlements read, trial start, plan request
→ manage_gym_subscription
```

## 63.5 Subscription rules

- A Subscription belongs to a Gym. A Gym_Owner can select a Plan only when Gym_Status is `active`.
- Stored states are `trialing`, `pending_payment`, and `active`. The reported states add `expired`, which is computed on read from the period end.
- Prices are whole paise in INR.
- Limits are `maxMembers`, `maxStaff`, and `maxBranches`. `null` means unlimited.
- A Subscription copies the Plan's values when it starts and when it is renewed. Plan edits never change a Subscription.
- Each Gym gets one trial ever and has at most one `pending_payment` Subscription. The database enforces both.
- A Super_Admin marks a request paid by hand. That ends the Subscription in effect, with no credit for remaining time.
- A trial cannot be marked paid. The owner submits a plan request instead.
- One billing period is one calendar month in UTC.
- A deactivated Plan is hidden from owners but stays renewable.
- Plans are never deleted.

---

# 64. Phase 3: Core Gym Management

The user confirmed Phase 3 on 2026-11-22. Its source of truth is `.kiro/specs/core-gym-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 63 still apply. Where they list only earlier items, this section adds to them.

## 64.1 Phase 3 adds only

- Member: a record owned by one Gym. No login and no User_Account.
- Membership_Product: a product that Gym sells. Name, price in paise, duration in days, active flag.
- Membership: at most one per Member. Assign, renew, switch, freeze, and unfreeze.
- A Member can be marked left. A left Member does not use a seat.
- A payment record on assign, renew, and switch: list price, amount received, date, and cash, UPI, or card. No gateway.
- The module `src/modules/members/`.
- The Permission `manage_members`, enabled on Gym_Owner and disabled on Super_Admin. It is not locked.

## 64.2 Phase 3 still excludes

- attendance and QR check-in
- Super_Admin monitoring, revenue, and usage metrics
- staff accounts and branches
- deleting a Member or a Membership_Product
- editing or deleting a payment record
- refunds and payment gateways
- enforcing `maxStaff`, `maxBranches`, or Feature_Flags

## 64.3 Protected actions

```text
Member list, member create, member update, leave, and restore
Membership product list, create, and update
Assign, renew, switch, freeze, and unfreeze
→ manage_members
```

Every action requires the caller's Gym and Gym_Status `active`.

## 64.4 Membership rules

- A Member may be stored with no Membership.
- Renew keeps the same product. An in-effect renew extends the stored end. An expired renew starts at the current time.
- Duration is a whole number of 24-hour days, from 1 to 3650.
- Stored states are `active` and `frozen`. `expired` is computed on read.
- Freeze stores one start time. Unfreeze adds the elapsed time to the end date. Past freezes are not stored.
- `maxMembers` from Entitlements blocks creating a Member who is not left. `null` means unlimited. `0` blocks every create. A left Member does not use a seat. Edit, renew, freeze, and unfreeze do not consume a seat. A lower limit later does not remove stored Members.
- Switch replaces the current product. The new period starts at the current time. Unused days are not credited. A frozen Membership can be switched, and the pause is cleared.
- Assign, renew, and switch each store one payment row. The row is not edited or deleted. The amount received may be lower than the list price.
- The default Member list omits left Members. `status` may be `active`, `expiring`, `expired`, `frozen`, `none`, or `left`. `expiring` means in effect and ending within 7 days.
- Creating a Member with a contact already stored for that Gym is rejected unless the request explicitly allows the duplicate.

---

# 65. Phase 4: Staff + Permissions

The user confirmed Phase 4 on 2026-11-22. Its source of truth is `.kiro/specs/staff-permissions/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 64 still apply. Where they list only earlier items, this section adds to them.

## 65.1 Phase 4 adds only

- Role_Template: three platform templates, `Owner`, `Manager`, and `Staff`. A Super_Admin with `manage_roles` reads them and changes their view, create, and manage flags. Templates are not Roles and are not deleted.
- Staff_Member: a User_Account that can sign in, linked to one Gym. The Gym_Owner creates it. It has a title `trainer`, `reception`, or `accountant`, a copied template, and its own view, create, and manage flags.
- The Role `Gym_Staff`. Public registration still creates only `Gym_Owner`.
- The Permission `manage_staff`, enabled on Gym_Owner and disabled on Super_Admin and on Gym_Staff. It is not locked.
- Enforcement of `maxStaff` from Entitlements when a staff member is created or enabled. `null` means unlimited. `0` blocks every create. A disabled staff member does not use a seat.
- An append-only audit log of template and staff changes. It is not a general audit system.
- The module `src/modules/staff/`.

## 65.2 Phase 4 still excludes

- attendance and QR check-in
- branches, payroll, shift schedules, and notifications
- Super_Admin monitoring of a gym's staff or members
- deleting a staff member, a template, or an audit row
- staff self-registration and password-reset email
- payment gateways
- enforcing `maxBranches` or Feature_Flags
- any change to Gym_Status or its transitions (§20)

## 65.3 Protected actions

```text
Role template list and update
Platform audit read
→ manage_roles

Staff list, create, update, disable, and enable
Gym audit read
→ manage_staff

Member list and membership product list
→ manage_members for a non-staff caller, or view for a staff caller

Member create, membership product create, and assign
→ manage_members for a non-staff caller, or create for a staff caller

Member update, leave, restore, product update, renew, switch, freeze, and unfreeze
→ manage_members for a non-staff caller, or manage for a staff caller
```

Staff routes require the caller's Gym and Gym_Status `active`. Template routes do not.

## 65.4 Staff rules

- A staff member belongs to one Gym. The request body does not select a Gym or an owner.
- The title does not grant permissions. The three flags do, and they are independent.
- Creating a staff member copies the template's flags. Later template edits do not change staff already stored.
- A Gym_Owner may replace the flags or apply a template again.
- Seeded flags are: Owner has view, create, and manage. Manager has view and create. Staff has view only.
- There is one sign-in endpoint. A disabled staff member cannot sign in. Authentication still does not depend on the three flags.
- A staff caller is authorized only by that staff member's flags. Enabling `manage_members` on `Gym_Staff` does not widen those flags.
- A non-staff caller keeps the Phase 3 `manage_members` checks.
- `maxStaff` counts staff who are not disabled. A lower limit later does not remove stored staff. Disable and update do not consume a seat. Enable does.
- The audit log stores no password and no password hash. A failed change stores no audit row.

---

# 66. Phase 5: Finance + Billing

The user confirmed Phase 5 on 2026-11-22. Its source of truth is `.kiro/specs/finance-billing/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 65 still apply. Where they list only earlier items, this section adds to them.

## 66.1 Phase 5 adds only

- Platform_Charge: one row when a subscription is marked paid, renewed, or marked failed. A paid charge copies the commission percent.
- Refund: a full refund of one paid platform charge. It does not change the subscription period.
- Failed subscription status: `pending_payment` can become `failed`. That status is terminal and is not in effect.
- Settlement: one record per UTC month for the commission still paid in that month.
- Expense: an append-only gym expense.
- Reads: platform report, gym income from membership payments, outstanding, ledger, invoice, receipt, and gym report.
- The Permission `manage_platform_finance`, enabled and locked on Super_Admin.
- The Permission `manage_gym_finance`, enabled on Gym_Owner and disabled on Super_Admin. It is not locked.
- The module `src/modules/finance/`.
- `COMMISSION_PERCENT`, a whole number from 0 to 100. Missing means 0.

## 66.2 Phase 5 still excludes

- payment gateways, including Razorpay, Stripe, and UPI collection
- bank payouts and stored card or bank details
- PDF invoices, invoice email, and receipt email
- partial refunds and proration
- collecting an outstanding balance later
- editing or deleting a membership payment or an expense
- backfilling charges for payments recorded before this phase
- staff access to finance
- any change to dashboard counts or Gym_Status

## 66.3 Protected actions

```text
Platform payment list, refund, mark failed, settlement, platform report
→ manage_platform_finance

Gym income, expense, outstanding, ledger, invoice, receipt, gym report
→ manage_gym_finance

Mark subscription paid
→ manage_subscriptions
```

Gym finance routes require the caller's Gym and Gym_Status `active`.

## 66.4 Finance rules

- Amounts are whole paise in INR.
- Commission is `floor(amount * percent / 100)` and is copied onto the charge.
- A refund is the full amount and does not shorten the subscription.
- Gym income is the membership payment recorded by assign, renew, or switch. There is no second income action.
- Outstanding is the positive gap between list price and amount received. It is a report only.
- The ledger running balance is income received minus expenses. It starts at 0 for the requested range.
- Invoice and receipt are JSON reads of one membership payment.
- The request body does not select a Gym.

---

# 67. Phase 6: Communication + Member Retention

The user confirmed Phase 6 on 2026-11-23. Its source of truth is `.kiro/specs/communication-retention/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 66 still apply. Where they list only earlier items, this section adds to them.

## 67.1 Phase 6 adds only

- Message_Template: platform copy for `whatsapp`, `sms`, and `push`. Templates are not deleted.
- Message: one stored send to one Member of the caller's Gym. Status is `sent` or `failed`.
- Gym automation settings for `expiry`, `payment`, and `inactive`, run by a request, not by a scheduler.
- Delivery analytics as counts by channel and status.
- The Permission `manage_message_templates`, enabled and locked on Super_Admin.
- The Permission `manage_communications`, enabled on Gym_Owner and disabled on Super_Admin. It is not locked.
- The module `src/modules/communications/`.

## 67.2 Phase 6 still excludes

- WhatsApp, SMS, and push providers
- scheduled jobs and email
- device tokens and push delivery to a phone
- editing or deleting a Message or a template
- staff access to communication
- Super_Admin lists of message bodies or member names
- any change to Gym_Status, subscriptions, or dashboard counts

## 67.3 Protected actions

```text
Template list, create, and update
Delivery analytics
→ manage_message_templates

Gym message list, manual send, automation read, automation update, and automation run
→ manage_communications
```

Gym communication routes require the caller's Gym and Gym_Status `active`.

## 67.4 Communication rules

- WhatsApp and SMS are `sent` only when the Member contact has at least 8 digits. Push is stored as `failed` because a Member has no device token.
- Placeholders are `{{memberName}}`, `{{gymName}}`, `{{endDate}}`, and `{{unpaidAmount}}`.
- Expiry is an in-effect Membership ending within 7 days. Payment is an outstanding gap above 0. Inactive is 14 days without an in-effect Membership.
- A run stores at most one automation Message per Member per trigger per UTC day, and at most 100 Messages.
- Left Members are not messaged. The request body does not select a Gym.

---

# 68. Gym profile fields

The user confirmed the optional gym fields on 2026-11-23 and removed gym branding the same day. Branding routes, colours, theme, and button style are not part of the API. Its source of truth for the fields that remain is `.kiro/specs/gym-profile-branding/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 67 still apply. Where they list only earlier items, this section adds to them.

## 68.1 This section adds only

- Three optional Gym columns: `contactEmail`, `description`, and `mapsUrl`.
- Those fields on `PATCH /gyms/me/profile`, and on every response that already returns a gym.

## 68.2 This section still excludes

- gym branding, including theme, colours, and button style
- a second logo field. The gym logo is an image uploaded to `POST /gyms/me/logo`, not a text value
- any change to Owner_Profile, authentication, roles, the permission set, finance, communication, members, or staff behavior
- audit-log entries for these edits
- any change to Gym_Status or its transitions (§20)
- any change to subscriptions

## 68.3 Protected actions

```text
Gym profile update, including the three optional fields
→ manage_gym_setup
```

No new Permission is added.

## 68.4 Profile rules

- The three fields are optional. A submitted `null` clears that field. An empty string is rejected. They do not count toward setup completion. The five setup fields stay non-clearable.
- They are accepted only by `PATCH /gyms/me/profile`, and only while Gym_Status is `setup_in_progress`. The locked error stays `Gym profile and basic setup cannot be changed while status is pending or active`.
- `contactEmail` reuses the existing email check and is at most 254 characters. `description` is 1 to 500 characters. `mapsUrl` is an absolute `https` URL of at most 2048 characters. Any other scheme is rejected.
- A bad optional value is 400 `Gym profile values are not valid`.
- Gym responses gain `contactEmail`, `description`, and `mapsUrl`. Existing rows are null. No existing response key changes type or meaning.
- `logoValue` is the public path of the uploaded image, or null before an upload. `PATCH /gyms/me/profile` does not accept it. `POST /gyms/me/logo` accepts one `logo` file: PNG, JPEG, WEBP, or GIF, at most 2,000,000 bytes, and only while the gym is `setup_in_progress`. The file bytes must match the declared image type. A missing or invalid file is 400 `Gym logo must be an image`.

---

# 69. Super Admin operations dashboard

The user confirmed this read on 2026-11-29. Its source of truth is `.kiro/specs/super-admin-dashboard/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 68 still apply. Revenue monitoring stays excluded.

## 69.1 This section adds only

- `GET /dashboard/operations`, protected by the existing `view_dashboard` permission.
- Organization, member, owner, and staff counts.
- Gyms grouped by the plan of the subscription that is in effect.
- Gym counts for members, staff, memberships, expenses, messages, and subscriptions.
- Logo-file byte size and file count.
- Request and server-error counts for the current process.
- Database availability for this read, and the newest 20 audit rows without detail or actor email.

## 69.2 This section still excludes

- revenue, commission, settlements, income, invoices, and amounts in paise
- attendance
- a new Permission
- any change to the four keys returned by `GET /dashboard`
- any change to finance reports
- stored request bodies, query strings, tokens, or error text

## 69.3 Count rules

- `inactiveGyms` is gyms whose status is `inactive`. `suspendedGyms` is gyms whose status is `suspended`. `archivedGyms` is gyms whose status is `archived`. Setup and approval counts stay on `GET /dashboard`.
- `newRegistrations` is gyms submitted in the last 30 days.
- `totalMembers` omits members who have left. `totalGymOwners` is the `Gym_Owner` role. `totalStaffUsers` includes disabled staff.
- A gym is counted under `none` when it has no subscription in effect.

---

# 70. Organization management

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/organization-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 69 still apply.

## 70.1 This section adds only

- Super Admin organization list, profile, create, edit, verify, owner assignment, history, and branch overview.
- Gym statuses `inactive`, `suspended`, and `archived`.
- The transitions in §70.3. Owner setup and `POST /gyms/:id/activate` stay as they are.
- The Permission remains `review_gyms`. No new Permission is added.

## 70.2 This section still excludes

- a second gym for one owner
- creating a branch, or storing a branch row. The branch overview is an empty list plus the current `maxBranches` entitlement
- revenue, prices, and finance amounts on these responses
- owner edits after `setup_in_progress`
- deleting a gym

## 70.3 Status rules

```text
setup_in_progress → pending     owner completes setup
pending → active                activate
active → inactive               deactivate
active → suspended              suspend
inactive → active               restore
suspended → active              restore
archived → active               restore
inactive → archived             archive
```

No other new transition is allowed. Archive is only from `inactive`. Suspend and deactivate are only from `active`.

## 70.4 Access

A gym that is not `active` remains blocked from member, staff, subscription, finance, and communication actions by the existing active-gym checks. Sign-in is unchanged.

## 70.5 Owner assignment

Create and assign-owner both require an existing `Gym_Owner` account that does not already have a gym. The request does not create a user and does not accept a role.

---

# 71. Gym owner and user administration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/user-administration/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 70 still apply.

## 71.1 This section adds only

- Super Admin creation of a `Gym_Owner` account. Public registration still creates only `Gym_Owner` and still does not create a gym.
- A platform-wide owner list and a user profile.
- Owner profile edits for `displayName` and `contact`.
- Account `disabledAt`, `lockedAt`, and `verifiedAt`.
- Admin password-reset initiation through the existing reset email.
- Login rows and revocable session rows. The access token remains a JWT. A token that carries a session id is rejected when that session is revoked, or when the account is disabled or locked.
- Linking a `Gym_Owner` who has no gym to an existing organization. One owner still has at most one gym.
- The Permission remains `manage_users`. Role assignment remains `PUT /users/role`.

## 71.2 This section still excludes

- creating a `Super_Admin` from registration or from `POST /users/owners`
- assigning `Gym_Staff` through role assignment
- changing a staff member's role or gym
- returning a password, password hash, reset token, or session token
- a second gym for one owner

## 71.3 Access rules

- Deactivate sets `disabledAt` and revokes open sessions. Activate clears `disabledAt` only.
- Lock sets `lockedAt` and revokes open sessions. Unlock clears `lockedAt` only.
- An admin cannot deactivate or lock the signed-in account.
- A successful password reset clears `lockedAt` and revokes open sessions. It does not clear `disabledAt`.
- Sign-in with a disabled account is 403 `Account is disabled`. Sign-in with a locked account is 403 `Account is locked`. A wrong password stays 401.

---

# 72. SaaS plan and entitlement administration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/saas-plan-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 71 still apply. This section supersedes only two sentences in §63.5: a plan with no subscription may be deleted, and a billing period follows the plan interval. Monthly remains one UTC calendar month. Quarterly is three and yearly is twelve.

## 72.1 This section adds only

- Plan `billingInterval` of `monthly`, `quarterly`, or `yearly`.
- Plan and subscription `maxStorageBytes`. `null` means unlimited.
- Module eligibility inside the existing feature flags: `custom_domain`, `member_app`, `crm`, and `analytics`.
- Deletion of a plan that no subscription references.
- Admin assignment, upgrade, downgrade, and an equal-price switch. These copy a new snapshot and do not create a platform charge.
- Stored subscription status `suspended`, and resume to `active` while the period is still open.
- Subscription history as the gym's subscription rows.

## 72.2 This section still excludes

- recording a payment, refund, invoice, commission, or settlement on the admin assignment routes
- changing `markPaid`, which still records a platform charge
- a domain product, member app, CRM product, or analytics product
- enforcement beyond the existing member, staff, and branch limits
- revenue on the Super Admin dashboard

## 72.3 Access

Plan create, update, and delete require `manage_plans`. Assignment, change, suspend, resume, and history require `manage_subscriptions`. Both stay locked on `Super_Admin`. An archived organization cannot receive a plan change. `expired` stays computed from the period end and is not stored.

---

# 73. Feature and module administration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/feature-module-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 72 still apply.

## 73.1 This section adds only

- A fixed catalog of ten modules: Owner Dashboard, Member Management, Attendance, Member App, Gym Website, Trainer Portal, CRM, WhatsApp Automation, Advanced Analytics, and Multi-branch.
- Activation, deactivation, and rollout of `general` or `beta`.
- A plan grant for each module, with a usage limit. `null` means unlimited.
- An organization exception of `allow`, `deny`, or `beta`, with an optional replacement usage limit.
- A read of the gym's effective module access. Plan grants apply only while a subscription is in effect. A beta module also needs a beta or allow exception.

## 73.2 This section still excludes

- adding or deleting module codes
- renaming `basic`, `pro`, or `enterprise` to Starter, Growth, or Pro
- building attendance, a gym website, a trainer portal, CRM, WhatsApp, a member app, or analytics
- enforcing the new module grants on existing member, staff, finance, or communication routes
- replacing `maxMembers`, `maxStaff`, `maxBranches`, or `maxStorageBytes`
- a payment, invoice, or refund

## 73.3 Access

Every module route requires `manage_plans`. An archived organization cannot receive an exception. A deactivated module is unavailable even when a plan or an exception would otherwise grant it. A deny exception overrides a plan grant.

---

# 74. Domain and website administration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/domain-website-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 73 still apply. This section adds the domain and website records that §72 and §73 did not build.

## 74.1 This section adds only

- One SaaS apex domain, site name, and optional support email.
- One subdomain per gym. The hostname is `{subdomain}.{apex domain}`.
- One optional custom domain per gym. Mapping it requires the in-effect subscription snapshot to include `custom_domain`.
- Ownership verification by a TXT lookup at `_fitmyfeat.{domain}`. Activation of that domain requires a successful lookup.
- Recorded SSL status. An active subdomain is `active`. A custom domain is `pending` until it is verified and activated.
- Website publication and a template catalog. Classic, Studio, and Compact are seeded.

## 74.2 This section still excludes

- issuing or renewing a certificate
- writing DNS records at a provider
- serving a public website or a page builder
- a second domain of either kind for one gym
- enforcing the `gym_website` module grant on these routes

## 74.3 Access

Every website route requires `review_gyms`. An archived organization cannot be changed. A subdomain label cannot be `www`, `api`, `admin`, `app`, `mail`, `static`, or `cdn`. A custom domain cannot be the apex domain or a name under it.

---

# 75. Platform role and permission administration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/platform-role-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 74 still apply. `GET /roles`, `POST /roles`, and `PATCH /roles/permissions` stay available. Locked `Super_Admin` permissions stay locked.

## 75.1 This section adds only

- Platform roles `Platform_Admin`, `Technical_Admin`, `Onboarding_Admin`, `Support_Admin`, and `Read_Only_Admin`.
- A rank and optional parent. A parent outranks the child. `Super_Admin` is rank 100.
- Flags for platform access, support access, and privileged access. Support access and privileged access are not combined.
- Permission groups for platform operations, customer support, technical operations, gym onboarding, read-only access, and privileged access.
- Privileged permissions `manage_roles` and `manage_platform_finance`. Only a privileged role can receive them.
- Audit rows for role changes and permission-group changes.

## 75.2 This section still excludes

- deleting or re-ranking `Super_Admin`, `Gym_Owner`, or `Gym_Staff`
- assigning `Gym_Staff` through `PUT /users/role`
- creating a second permission name
- changing staff role templates into platform roles
- disabling a locked permission on `Super_Admin`

## 75.3 Access

Every new platform-role and permission-group route requires `manage_roles`. A role that still has users, or that still has child roles, cannot be deleted.

---

# 76. Platform configuration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/platform-configuration/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 75 still apply. `NODE_ENV`, CORS, the JWT lifetime, and provider secrets stay in the process environment.

## 76.1 This section adds only

- One `platform_settings` row for the SaaS name, support contact, web and app URLs, and a staging or production label.
- Authentication policy `allowRegistration`, session age in minutes, and stored OTP length and lifetime.
- Stored email and SMS provider choices, notification switches, local upload size, API version, and a request-limit count.
- Maintenance mode and its message. Localization `en` or `hi`, an IANA time zone, brand name, and a primary color.
- Read-only `runtimeEnvironment`, `emailSecretConfigured`, and `accessTokenMinutes` on the settings response.

## 76.2 This section still excludes

- storing or returning an API key, SMTP password, or SMS secret
- changing `NODE_ENV`, CORS, or the JWT `expiresIn` from the database
- sending OTP or SMS
- switching the logo upload driver
- enforcing a rate limit when the stored limit is 0

## 76.3 Access

`GET /platform-settings` and `PATCH /platform-settings` require `manage_roles`. While maintenance is on, only `GET /health`, `POST /auth/sign-in`, and an authenticated `Super_Admin` proceed. Closed registration rejects `POST /auth/register`. A token with a session id expires when that session is older than `sessionMinutes`. If the settings table is missing, those checks stay open.

---

# 77. Technical monitoring and operations

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/technical-operations/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 76 still apply. `GET /dashboard` and `GET /dashboard/operations` stay unchanged.

## 77.1 This section adds only

- A process snapshot for API usage, CPU count, load average, and memory.
- A database check with `SELECT 1`, latency, and the current connection count when Postgres exposes it.
- Redis and queue status. This process has no Redis client and no job queue, so those reads stay `not_configured` unless `REDIS_URL` is present, in which case Redis is `not_checked`.
- Backend exceptions already captured in the process, plus frontend log lines posted by a dashboard user.
- The daily reminder job and its last recorded run.
- Local logo-storage size.
- Backup, restore, deployment, and incident records.
- The settings environment label beside the process environment.
- Failed, disabled, and locked sign-ins from the last 24 hours. The response includes the account email and no password or hash.

## 77.2 This section still excludes

- reading or returning provider secrets
- opening a Redis connection or adding a queue
- running `pg_dump`, `pg_restore`, or any other command that copies or replaces the database
- deploying a release from a deployment record
- changing `GET /dashboard/operations`

## 77.3 Access

Monitoring reads and frontend log lines require `view_dashboard`. Recording a backup, restore, deployment, or incident, and resolving or completing those records, requires `manage_roles`. A restore is stored only after the body contains `confirmation: "RESTORE"`. Completing it sets the record to `completed` and returns `executed: false`.

---

# 78. Support and customer success

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/support-customer-success/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 77 still apply. `GET /organizations/:id/history` stays the paged organization audit.

## 78.1 This section adds only

- Gym support tickets with priority, resolution status, an assignee, and internal notes.
- A support read of the latest organization audit rows.
- Onboarding steps `account`, `profile`, `subscription`, `staff`, and `website`, each `pending` or `done`.
- Draft and published announcements, release notes, and knowledge-base articles.
- A platform notification record with `delivery: "recorded"` and `sent: false`.
- Customer feedback with a rating from 1 to 5 and status `new`, `reviewed`, or `archived`.

## 78.2 This section still excludes

- a gym-owner ticket inbox
- emailing or texting an announcement or notification
- changing gym status from an onboarding step
- a second organization audit log

## 78.3 Access

Every support route requires `review_gyms`. An assignee must belong to a role with support access or platform access. A gym owner or gym staff user cannot be assigned. Ticket status `assigned` is set by the assign route, not by a priority update.

---

# 79. Audit and security management

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/audit-security/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 78 still apply. Existing organization history, user login pages, and `POST /users/:id/sessions/:sessionId/revoke` stay available.

## 79.1 This section adds only

- A read of audit rows by category: platform, organization, permission, tenant, subscription, support, and admin.
- Login history and failed sign-ins from `user_logins`, including the account email and no password or hash.
- Derived security alerts for five or more failed sign-ins in 60 minutes, and for locked or disabled sign-ins in 24 hours.
- A platform session list and a revoke route that also writes `session_revoked`.
- Process-scoped API access lines with method, path, and status. The path has no query string.
- A data-access row when an operator opens an organization activity list or a user's login list through this module.
- Audit rows for admin subscription assignment, change, suspension, and resume.
- Audit rows for opening a support ticket, assigning it, and adding an internal note. The note text is not copied into the audit row.

## 79.2 This section still excludes

- storing request bodies, tokens, passwords, or provider secrets
- a durable warehouse of every API call
- replacing the paged organization history or the user administration session routes

## 79.3 Access

Audit reads require `view_dashboard`. `POST /audit/sessions/:id/revoke` requires `manage_users`.

---

# 80. SaaS onboarding management

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/saas-onboarding/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 79 still apply. Registration, organization creation, plan assignment, module grants, subdomain assignment, gym setup, and activation stay on their existing routes. The support onboarding checklist stays a separate manual record.

## 80.1 This section adds only

- A derived onboarding pipeline: registration, organization, owner, plan, features, subdomain, login, setup, and active.
- The current stage is the first stage that is not done. A gym is complete only when every stage is done.
- Owners who have registered and do not yet have a gym, shown at the organization stage.
- A count of incomplete and fully active gyms.

## 80.2 This section still excludes

- a second registration or activation route
- changing gym status from this module
- treating the manual support checklist as this pipeline

## 80.3 Access

`GET /onboarding` and `GET /onboarding/:id` require `review_gyms`. Archived gyms stay off the list and remain available by id.

---

# 81. Gym owner business overview

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/gym-owner-dashboard/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 80 still apply. `GET /dashboard`, `GET /dashboard/operations`, and `GET /dashboard/activity` stay the platform reads.

## 81.1 This section adds only

- `GET /gym/overview` for the caller's active gym.
- Counts of active, inactive, and left members, new registrations from the last 30 days, and memberships expiring within 7 days.
- Membership distribution by product name.
- Renewal counts for the current UTC month and the last 30 days, with no amounts.
- Trainer and staff counts.
- Derived notifications for new registrations and expiring memberships.
- A recent activity list from gym audit rows, member registration, and membership payment actions.

## 81.2 This section still excludes

- paise amounts, invoices, and platform revenue
- any change to the four keys of `GET /dashboard`

Attendance counts come from §85. Lead counts come from §88. Upcoming class labels come from §89.

## 81.3 Access

The overview requires member view access: `manage_members` for a gym owner, or `canView` for staff. The gym must be `active`.

---

# 82. Gym profile configuration

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/gym-profile-configuration/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 81 still apply. `PATCH /gyms/me/profile`, `PATCH /gyms/me/setup`, and `POST /gyms/me/logo` stay locked after `setup_in_progress`.

## 82.1 This section adds only

- A gym configuration for phone, public email, opening and closing times, two colors, policies, facilities, and string settings.
- A logo upload on `POST /gyms/me/configuration/logo` that can replace the existing logo after setup.
- Gym holidays by date.
- Gym branches limited by the in-effect subscription `maxBranches`.
- The organization branch read returns those stored branches.

## 82.2 This section still excludes

- changing gym name, description, address, or timing through this configuration
- a second gym for one owner
- branding on `PATCH /gyms/me/profile`

## 82.3 Access

Configuration, holidays, branches, and the configuration logo require `manage_gym_setup`. An archived gym cannot be changed. A plan with `maxBranches` of 0 cannot add a branch. A branch that still has members cannot be deleted.

---

# 83. Member records

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/member-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 82 still apply. Leave, restore, membership assignment, renew, switch, freeze, and unfreeze stay as they are.

## 83.1 This section adds only

- An account status of `active`, `inactive`, or `suspended`, separate from membership status and from `leftAt`.
- A required member image on create, returned as `imageValue`. Edit can replace that image. Import does not include an image.
- Internal note entries, private documents, a derived history, CSV export, and JSON import.
- Transfer of a member onto a branch that the gym already stores.

## 83.2 This section still excludes

- a member login or a second user account
- changing `leftAt` through activate, deactivate, or suspend
- deleting a member, a membership, or a payment
- attendance, QR, or a public document URL

## 83.3 Access

The new reads use member view access. Status changes, notes, documents, transfer, and import use the same create or manage access as the existing member routes. The gym must be `active`. A left member cannot be changed by these routes.

---

# 84. Membership management

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/membership-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 83 still apply. Assign, renew, switch, freeze, and unfreeze keep their payment records.

## 84.1 This section adds only

- A plan interval of `monthly`, `quarterly`, or `yearly`, stored as 30, 90, or 365 days.
- Plan benefits and a rules text on the membership product.
- Extension by 1 to 90 days, with no payment.
- Upgrade and downgrade, which use the existing switch and its payment, checked against the current snapshot price.
- A cancellation request that ends the current period only when approved.
- Expired membership list and plan history from payments, extensions, and cancellations.

## 84.2 This section still excludes

- a second membership on one member
- editing or deleting a payment
- refunds and unused-day credit
- deleting a membership product

## 84.3 Access

Product create stays member create access. Product edit, extension, upgrade, downgrade, and cancellation stay member manage access. Expired memberships, cancellation list, and history use member view access. The gym must be `active`.

---

# 85. Attendance

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/attendance-management/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 84 still apply. `GET /dashboard` stays the four platform counts.

## 85.1 This section adds only

- A visit with a check-in, an optional check-out, and a source of `manual` or `qr`.
- A member attendance code used by the QR check-in. The API does not generate an image.
- Daily and monthly reports, visit history, a correction, and absence alerts.
- Real attendance counts on `GET /gym/overview`: `recorded` is true, `today` is the distinct members checked in today, and `month` is the daily counts for the current UTC month.

## 85.2 This section still excludes

- a member login
- a public QR image or a camera
- SMS or email alerts
- lead and class records

## 85.3 Access

History, reports, alerts, and the attendance code use member view access. Check-in uses member create access. Check-out and correction use member manage access. The gym must be `active`. Check-in requires a member who has not left, an active account, and a membership in effect. A second open visit is rejected.

---

# 86. Staff operations

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/staff-operations/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 85 still apply. Creating staff, templates, the three flags, disable, enable, and `GET /audit-log` stay as they are.

## 86.1 This section adds only

- Roster reads for trainers, reception, and managers.
- A staff phone and bio.
- One trainer assigned to a member.
- Weekly shifts, a present or absent mark per day, and leave requests.
- Staff activity remains the existing gym audit log.

## 86.2 This section still excludes

- a new permission name
- deleting a staff account
- payroll
- member attendance on a staff route

## 86.3 Access

Every new route requires `manage_staff` and an active gym. A receptionist is stored with title `reception`. A manager is a staff member whose template is `Manager`. The title still does not grant the three flags.

---

# 87. Workout and diet

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/workout-diet/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 86 still apply. Member attendance and `GET /dashboard` stay unchanged.

## 87.1 This section adds only

- An exercise library with the categories chest, back, legs, shoulders, arms, core, cardio, and full body.
- One private image or short video on an exercise.
- Workout templates and diet templates.
- One assigned workout, with weekdays, and one assigned diet per member.
- Progress rows in grams and trainer feedback.

## 87.2 This section still excludes

- a public media URL
- video transcoding
- a second current workout or diet for one member

## 87.3 Access

Reads use member view access. Library edits, assignment, progress, and feedback use member manage access. The gym must be active. A staff trainer can add feedback only for a member assigned to that trainer. The gym owner can add feedback for any member.

---

# 88. Leads and CRM

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/lead-crm/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 87 still apply. `GET /dashboard` stays unchanged. Follow-ups are stored and are not sent by email or SMS.

## 88.1 This section adds only

- A lead with source `manual`, `website`, or `walk_in`.
- Stages `new`, `contacted`, `trial`, `converted`, and `lost`. A lost lead stores a reason.
- One optional sales assignee. Any enabled staff account can be assigned.
- Follow-ups, trial sessions, notes, and a history of those interactions.
- A public website enquiry for an active published subdomain.
- Conversion counts on `GET /leads/reports/conversion` and on `GET /gym/overview`.

## 88.2 This section still excludes

- sending a reminder
- creating a member automatically when a lead is converted
- a new permission name

## 88.3 Access

The public enquiry is `POST /website-enquiries`. The other reads use member view access. Creating a lead uses member create access. Stage changes, assignment, notes, follow-ups, and trials use member manage access. The gym must be active. A converted or lost lead rejects a new note, follow-up, trial, or assignment.

---

# 90. Gym website content

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/gym-website/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 89 still apply. The §74 admin routes stay on `review_gyms`. This section does not serve HTML, issue a certificate, or write DNS.

## 90.1 This section adds only

- Page content for the headline, introduction, about text, facilities, testimonials, and a private gallery.
- Selected trainer profiles and selected membership plans.
- Contact fields that fall back to the gym profile when empty.
- SEO title and description.
- Owner publishing, template choice, and the existing custom-domain checks.
- A public JSON page for a published, active subdomain.
- A public trial booking that stores a website lead and one scheduled trial.

## 90.2 This section still excludes

- a rendered public website
- a second logo or a second pair of brand colors
- a second custom domain
- sending the enquiry or the trial request

## 90.3 Access

Owner edits require `manage_gym_setup` and an active gym. Logo, colors, phone, and public email stay on the gym configuration routes. `GET /website-pages/:subdomain` is public only when the subdomain is active, the gym is active, and the site is published. Closing enquiries or trials rejects the public form.

---

# 89. Classes and sessions

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/class-sessions/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 88 still apply. `GET /dashboard` stays unchanged. No booking message is sent.

## 89.1 This section adds only

- A fitness class with a capacity of 1 to 100 and one optional trainer.
- A weekly schedule of weekday and time slots.
- A session for a date, created when that day is listed.
- Bookings in `requested`, `waiting`, `approved`, `cancelled`, `attended`, or `missed`.
- A class report and upcoming labels on `GET /gym/overview`.

## 89.2 This section still excludes

- a member login
- sending a booking message
- a new permission name

## 89.3 Access

Reads and reports use member view access. Creating a class or a booking uses member create access. Schedule, trainer, capacity, approval, cancellation, and participation use member manage access. The gym must be active. A trainer must have title `trainer` and an enabled account. Approved, attended, and missed bookings use a seat. A further booking waits. Cancelling a booking does not approve the next waiting member.

---

# 91. Member app management

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/member-app/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 90 still apply. Members still have no login. `GET /dashboard` stays unchanged.

## 91.1 This section adds only

- An app name and optional colors. The gym logo stays the logo.
- Switches for workouts, diet, membership, attendance, announcements, and communication.
- Visibility flags for workout detail, diet portions, membership fields, and the QR code.
- An app-enabled flag per member that does not change account status.
- Announcements, stored push notifications, and stored member messages.

## 91.2 This section still excludes

- a member login
- a push provider, email, or SMS
- a change to the workout library, diet plans, payments, or staff attendance routes

## 91.3 Access

Every route requires `manage_gym_setup` and an active gym. A notification and a member message are stored with `delivery: "recorded"` and `sent: false`.

---

# 92. Marketing and retention

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/marketing/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 91 still apply. Existing message templates and `/gym-communications` stay unchanged. `GET /dashboard` stays unchanged.

## 92.1 This section adds only

- Offers and coupons as percent discounts. A redemption does not change a payment.
- One referral program and loyalty points.
- Lead and member campaigns, renewal reminders, and birthday messages.
- WhatsApp, SMS, and email as enabled channels with no stored credentials.
- Fitness challenges and rewards paid in points.

## 92.2 This section still excludes

- calling WhatsApp, an SMS gateway, Resend, or any other sender
- a payment discount
- a new permission name

## 92.3 Access

Every route requires `manage_communications` and an active gym. A campaign is stored with `delivery: "recorded"` and `sent: false`. A disabled channel cannot be used for a campaign.

---

# 93. Reports and analytics

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/reports/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 92 still apply. `GET /dashboard` stays unchanged. The daily and monthly attendance routes, the lead conversion route, and the class range report stay unchanged.

## 93.1 This section adds only

- `GET /reports` for the caller's active gym.
- Current member, membership, attendance, renewal, and lead counts.
- Trainer assignments, class participation for the current UTC month, retention, branch counts, and the newest gym audit rows.

## 93.2 This section still excludes

- payment amounts
- a date query on this route
- any change to the four keys of `GET /dashboard`

## 93.3 Access

The report uses member view access. The gym must be active. Active and inactive members use the same definitions as §81.

---

# 94. Inventory and equipment

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/inventory/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 93 still apply. `GET /dashboard` stays unchanged.

## 94.1 This section adds only

- Equipment with a fixed category and a status of available, in use, maintenance, or retired.
- Maintenance schedules and repair history.
- Inventory items, stock changes, suppliers, and a low-stock list.
- Purchase records that increase stock. The amount is stored in paise and is not added to expenses.

## 94.2 This section still excludes

- a sent low-stock message
- a change to the four keys of `GET /dashboard`
- payment amounts on the overview or the reports snapshot

## 94.3 Access

Every route requires `manage_gym_setup` and an active gym. A retired asset cannot receive a new maintenance schedule.

---

# 95. Member support and communication

The user confirmed this module on 2026-11-29. Its source of truth is `.kiro/specs/member-support/` (`requirements.md`, `design.md`, and `tasks.md`). Sections 1 to 94 still apply. `GET /dashboard` stays unchanged. Platform `/support`, `/gym-communications`, member-app announcements, and workout trainer feedback stay unchanged.

## 95.1 This section adds only

- Member complaints and support requests under `/member-support`.
- Ticket notes, status tracking, and a stored resolution.
- Member feedback that can be marked reviewed.
- Trainer messages stored with `delivery: "recorded"` and `sent: false`.
- Gym announcements that can be published without sending a message.

## 95.2 This section still excludes

- email, SMS, WhatsApp, and push delivery
- any change to platform support tickets
- any change to the four keys of `GET /dashboard`

## 95.3 Access

Reads require member view. New tickets, feedback, and announcements require member create. Status, resolution, notes, review, trainer messages, and announcement edits require member manage. The gym must be active. A resolved or closed ticket cannot take another note.

