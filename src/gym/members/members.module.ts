import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { SubscriptionsModule } from '../../platform/subscriptions/subscription-lifecycle/module/public.js';
import { MembershipProductsController } from '../memberships/membership-products.controller.js';
import { MembersController } from './records/members.controller.js';
import { MemberRecordsService } from './records/member-records.service.js';
import { MembershipRecordsController } from '../memberships/membership-records.controller.js';
import { MembershipRecordsService } from '../memberships/membership-records.service.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [StaffModule, SubscriptionsModule],
  controllers: [MembersController, MembershipProductsController, MembershipRecordsController],
  providers: [MembersService, MemberRecordsService, MembershipRecordsService],
})
export class MembersModule {}
