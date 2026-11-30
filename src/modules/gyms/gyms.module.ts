import { Module } from '@nestjs/common';
import { GymConfigurationService } from './gym-configuration.service.js';
import { GymsController } from './gyms.controller.js';
import { GymsService } from './gyms.service.js';

@Module({
  controllers: [GymsController],
  providers: [GymsService, GymConfigurationService],
  exports: [GymsService],
})
export class GymsModule {}
