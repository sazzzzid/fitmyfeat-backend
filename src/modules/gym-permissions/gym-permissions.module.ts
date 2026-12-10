import { Module } from '@nestjs/common';
import { GymPermissionsController } from './gym-permissions.controller.js';
import { GymPermissionsService } from './gym-permissions.service.js';

@Module({
  controllers: [GymPermissionsController],
  providers: [GymPermissionsService],
})
export class GymPermissionsModule {}
