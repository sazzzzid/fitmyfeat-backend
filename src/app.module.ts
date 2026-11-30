import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ApiUsageMiddleware } from './common/telemetry/api-usage.middleware.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { PlatformPolicyGuard } from './modules/platform-settings/platform-policy.guard.js';
import configuration from './config/configuration.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { GymOverviewModule } from './modules/gym-overview/gym-overview.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { WorkoutModule } from './modules/workouts/workout.module.js';
import { LeadsModule } from './modules/leads/leads.module.js';
import { ClassesModule } from './modules/classes/classes.module.js';
import { GymWebsiteModule } from './modules/gym-website/gym-website.module.js';
import { MemberAppModule } from './modules/member-app/member-app.module.js';
import { MarketingModule } from './modules/marketing/marketing.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { MemberSupportModule } from './modules/member-support/member-support.module.js';
import { GymsModule } from './modules/gyms/gyms.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { OperationsModule } from './modules/operations/operations.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { MembersModule } from './modules/members/members.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { FinanceModule } from './modules/finance/finance.module.js';
import { CommunicationsModule } from './modules/communications/communications.module.js';
import { OwnerProfilesModule } from './modules/owner-profiles/owner-profiles.module.js';
import { ModulesModule } from './modules/modules/modules.module.js';
import { PlansModule } from './modules/plans/plans.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PlatformSettingsModule } from './modules/platform-settings/platform-settings.module.js';
import { WebsitesModule } from './modules/websites/websites.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    AuditModule,
    UsersModule,
    WebsitesModule,
    PlatformSettingsModule,
    RolesModule,
    OwnerProfilesModule,
    GymsModule,
    GymOverviewModule,
    AttendanceModule,
    WorkoutModule,
    LeadsModule,
    ClassesModule,
    GymWebsiteModule,
    MemberAppModule,
    MarketingModule,
    ReportsModule,
    InventoryModule,
    MemberSupportModule,
    OrganizationsModule,
    OperationsModule,
    OnboardingModule,
    DashboardModule,
    PlansModule,
    ModulesModule,
    SubscriptionsModule,
    SupportModule,
    MembersModule,
    StaffModule,
    FinanceModule,
    CommunicationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: PlatformPolicyGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ApiUsageMiddleware).forRoutes('{*path}');
  }
}
