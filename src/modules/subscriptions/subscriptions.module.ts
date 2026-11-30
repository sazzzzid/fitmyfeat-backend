import { Module } from '@nestjs/common';
import { GymsModule } from '../gyms/gyms.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { SubscriptionAdminController } from './subscription-admin.controller.js';
import { SubscriptionAdminService } from './subscription-admin.service.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Module({
  imports: [GymsModule, FinanceModule],
  controllers: [SubscriptionsController, SubscriptionAdminController],
  providers: [SubscriptionsService, SubscriptionAdminService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
