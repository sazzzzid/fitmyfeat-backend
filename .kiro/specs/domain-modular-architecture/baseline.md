# Baseline

Recorded before the domain move. No source files were changed for this inventory.

## Gates

| Command | Result |
| --- | --- |
| `pnpm exec tsc --noEmit -p tsconfig.build.json` | pass |
| `pnpm run lint` | pass |
| `pnpm test` | pass, 82 files, 426 tests |

`forwardRef` does not appear under `src/` or `test/`.

## Nest module imports

`AppModule` imports `ConfigModule`, `DatabaseModule`, and the feature modules below. `DatabaseModule` is global and exports `PrismaService` and `PlatformSeedService`.

| Module | Imports |
| --- | --- |
| AttendanceModule | StaffModule |
| AuthModule | PassportModule, JwtModule, ConfigModule. Exports AuthService, JwtModule |
| CommunicationsModule | GymsModule, ScheduleModule |
| FinanceModule | GymsModule. Exports FinanceService |
| GymOverviewModule | StaffModule |
| GymWebsiteModule | StaffModule, WebsitesModule, LeadsModule |
| LeadsModule | StaffModule. Exports LeadsService |
| MarketingModule | StaffModule |
| MemberSupportModule | StaffModule |
| MembersModule | StaffModule, SubscriptionsModule |
| PlansModule | ModulesModule, WebsitesModule. Exports PlansService, PlanSeedService |
| ReportsModule | StaffModule |
| StaffModule | GymsModule, SubscriptionsModule. Exports StaffService |
| SubscriptionsModule | GymsModule, FinanceModule. Exports SubscriptionsService |
| UsersModule | AuthModule. Exports UsersService |

Dashboard, Organizations, Roles, Operations, GymPermissions, OwnerProfiles, PlatformSettings, Audit, Support, Gyms, Modules, Onboarding, Websites, Marketplace, and Health declare no feature-module imports. Marketplace exports MarketplaceService. Several others export their service.

There are 88 relative imports from one `src/modules/*` directory into another. The largest edges are members to staff and subscriptions, communications to finance, marketplace to subscriptions, staff to gyms and subscriptions, and subscriptions to finance.

## Routes

Controller prefixes are unchanged by this inventory: `attendance`, `members`, `organizations`, `plans`, `auth`, `marketplace`, `gym-marketplace`, `roles`, `operations`, `member-support`, `subscriptions`, `dashboard`, `gym`, `admin/gyms`, `owner-profile`, `platform-settings`, `audit`, `support`, `users`, `marketing`, `platform-finance`, `gym-finance`, `membership-products`, `staff`, `role-templates`, `audit-log`, `gyms`, `onboarding`, `gym-communications`, `reports`. Some controllers use an empty prefix and declare the path on each method (`message-templates`, website, leads, health, platform roles, staff records, gym website).
