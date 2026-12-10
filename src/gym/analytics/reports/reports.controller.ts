import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../../app/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @RequireMemberAccess('view', 'reports')
  report(@CurrentUser() user: AuthenticatedUser) {
    return this.reports.report(user.id);
  }
}
