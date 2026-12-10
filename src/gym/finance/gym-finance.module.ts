import { Module } from '@nestjs/common';
import { GymsModule } from '../profile/gyms.module.js';
import { GymFinanceController } from './gym-finance.controller.js';
import { GymFinanceService } from './gym-finance.service.js';

@Module({
  imports: [GymsModule],
  controllers: [GymFinanceController],
  providers: [GymFinanceService],
})
export class GymFinanceModule {}
