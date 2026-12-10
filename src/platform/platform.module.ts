import { PlatformSeedService } from './platform-seed.service.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PlatformSettingsModule } from './settings/platform-settings.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { SubscriptionsModule } from './subscriptions/subscription-lifecycle/subscriptions.module.js';
import { PlansModule } from './subscriptions/plans/plans.module.js';
import { SubscriptionBillingModule } from './subscriptions/billing/subscription-billing.module.js';
import { ModulesModule } from './feature-management/feature-catalog/modules.module.js';
import { GymPermissionsModule } from './feature-management/gym-feature-entitlements/gym-permissions.module.js';
import { AuditModule } from './audit/audit.module.js';
import { SupportModule } from './support/support.module.js';
import { PlatformFinanceModule } from './finance/platform-finance.module.js';
import { RolesModule } from './access-control/roles.module.js';
import { DashboardModule } from './analytics/dashboard/dashboard.module.js';
import { Module } from '@nestjs/common';

@Module({
  imports: [
    OrganizationsModule,
    PlatformSettingsModule,
    OperationsModule,
    SubscriptionsModule,
    PlansModule,
    SubscriptionBillingModule,
    ModulesModule,
    GymPermissionsModule,
    AuditModule,
    SupportModule,
    PlatformFinanceModule,
    RolesModule,
    DashboardModule,
  ],
  providers: [PlatformSeedService],
  exports: [PlatformSeedService, PlatformSettingsModule],
})
export class PlatformModule {}
