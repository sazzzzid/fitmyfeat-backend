import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { MemberAppController } from './member-app.controller.js';
import { MemberAppService } from './member-app.service.js';

@Module({
  imports: [StaffModule],
  controllers: [MemberAppController],
  providers: [MemberAppService],
})
export class MemberAppModule {}
