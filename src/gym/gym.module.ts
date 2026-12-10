import { AttendanceModule } from './attendance/attendance.module.js';
import { GymConfigurationModule } from './configuration/gym-configuration.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { WebsitesModule } from './website/domain-management/websites.module.js';
import { GymWebsiteModule } from './website/content-management/gym-website.module.js';
import { MemberSupportModule } from './member-support/member-support.module.js';
import { GymAuditModule } from './audit/gym-audit.module.js';
import { GymsModule } from './profile/gyms.module.js';
import { OwnerProfilesModule } from './profile/owner-profile/owner-profiles.module.js';
import { MarketingModule } from './marketing/marketing.module.js';
import { GymFinanceModule } from './finance/gym-finance.module.js';
import { MembersModule } from './members/members.module.js';
import { StaffModule } from './staff/staff.module.js';
import { RoleTemplatesModule } from './access-control/role-templates/role-templates.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { CommunicationsModule } from './communications/communications.module.js';
import { GymOverviewModule } from './analytics/dashboard/gym-overview.module.js';
import { ReportsModule } from './analytics/reports/reports.module.js';
import { Module } from '@nestjs/common';

@Module({
  imports: [
    AttendanceModule,
    GymConfigurationModule,
    LeadsModule,
    WebsitesModule,
    GymWebsiteModule,
    MemberSupportModule,
    GymAuditModule,
    GymsModule,
    OwnerProfilesModule,
    MarketingModule,
    GymFinanceModule,
    MembersModule,
    StaffModule,
    RoleTemplatesModule,
    OnboardingModule,
    CommunicationsModule,
    GymOverviewModule,
    ReportsModule,
  ],
})
export class GymModule {}
