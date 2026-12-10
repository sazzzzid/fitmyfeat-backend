import { Module } from '@nestjs/common';
import { GymsModule } from '../profile/gyms.module.js';
import { SubscriptionsModule } from '../../platform/subscriptions/subscription-lifecycle/module/public.js';
import { StaffRecordsController } from './staff-records.controller.js';
import { StaffRecordsService } from './staff-records.service.js';
import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';

@Module({
  imports: [GymsModule, SubscriptionsModule],
  controllers: [StaffController, StaffRecordsController],
  providers: [StaffService, StaffRecordsService],
  exports: [StaffService],
})
export class StaffModule {}
