import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { AuditLogController } from './audit-log.controller.js';

@Module({
  imports: [StaffModule],
  controllers: [AuditLogController],
})
export class GymAuditModule {}
