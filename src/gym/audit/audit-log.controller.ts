import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequireAuditScope } from '../../app/decorators/require-audit-scope.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { AuditLogQueryDto } from '../staff/dto/index.js';
import { StaffService } from '../staff/staff.service.js';

@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  @RequireAuditScope()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: AuditLogQueryDto) {
    return this.staffService.listAudit(user.id, query.scope, query);
  }
}
