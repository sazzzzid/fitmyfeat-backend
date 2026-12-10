import { Module } from '@nestjs/common';
import { GymConfigurationService } from './gym-configuration.service.js';

@Module({
  providers: [GymConfigurationService],
  exports: [GymConfigurationService],
})
export class GymConfigurationModule {}
