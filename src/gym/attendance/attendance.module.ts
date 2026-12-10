import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { AttendanceCodeController } from './attendance-code.controller.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';

@Module({
  imports: [StaffModule],
  controllers: [AttendanceController, AttendanceCodeController],
  providers: [AttendanceService],
})
export class AttendanceModule {}
