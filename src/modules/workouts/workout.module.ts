import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { WorkoutController } from './workout.controller.js';
import { WorkoutService } from './workout.service.js';

@Module({
  imports: [StaffModule],
  controllers: [WorkoutController],
  providers: [WorkoutService],
})
export class WorkoutModule {}
