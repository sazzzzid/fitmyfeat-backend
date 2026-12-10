import { Module } from '@nestjs/common';
import { StaffModule } from '../../staff/staff.module.js';
import { GymOverviewController } from './gym-overview.controller.js';
import { GymOverviewService } from './gym-overview.service.js';

@Module({
  imports: [StaffModule],
  controllers: [GymOverviewController],
  providers: [GymOverviewService],
})
export class GymOverviewModule {}
