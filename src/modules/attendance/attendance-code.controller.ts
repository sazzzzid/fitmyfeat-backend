import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../common/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { AttendanceService } from './attendance.service.js';

@Controller('members')
export class AttendanceCodeController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get(':id/attendance-code')
  @RequireMemberAccess('view', 'attendance')
  code(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.attendance.code(user.id, id);
  }
}
