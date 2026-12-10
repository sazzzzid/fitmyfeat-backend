import { Module } from '@nestjs/common';
import { SubscriptionBillingService } from './subscription-billing.service.js';

@Module({
  providers: [SubscriptionBillingService],
  exports: [SubscriptionBillingService],
})
export class SubscriptionBillingModule {}
