import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { MarketingController } from './marketing.controller.js';
import { MarketingService } from './marketing.service.js';

@Module({
  imports: [StaffModule],
  controllers: [MarketingController],
  providers: [MarketingService],
})
export class MarketingModule {}
