import { Module } from '@nestjs/common';
import { GymConfigurationModule } from '../configuration/gym-configuration.module.js';
import { GymsController } from './gyms.controller.js';
import { GymsService } from './gyms.service.js';

@Module({
  imports: [GymConfigurationModule],
  controllers: [GymsController],
  providers: [GymsService],
  exports: [GymsService],
})
export class GymsModule {}
