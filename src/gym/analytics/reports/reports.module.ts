import { Module } from '@nestjs/common';
import { StaffModule } from '../../staff/staff.module.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [StaffModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
