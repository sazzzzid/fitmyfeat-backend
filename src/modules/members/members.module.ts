import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { MembershipProductsController } from './membership-products.controller.js';
import { MembersController } from './members.controller.js';
import { MemberRecordsService } from './member-records.service.js';
import { MembershipRecordsController } from './membership-records.controller.js';
import { MembershipRecordsService } from './membership-records.service.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [StaffModule, SubscriptionsModule],
  controllers: [MembersController, MembershipProductsController, MembershipRecordsController],
  providers: [MembersService, MemberRecordsService, MembershipRecordsService],
})
export class MembersModule {}
