import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { MemberSupportController } from './member-support.controller.js';
import { MemberSupportService } from './member-support.service.js';

@Module({
  imports: [StaffModule],
  controllers: [MemberSupportController],
  providers: [MemberSupportService],
})
export class MemberSupportModule {}
