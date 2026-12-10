import { Module } from '@nestjs/common';
import { StaffModule } from '../../staff/staff.module.js';
import { RoleTemplatesController } from './role-templates.controller.js';

@Module({
  imports: [StaffModule],
  controllers: [RoleTemplatesController],
})
export class RoleTemplatesModule {}
