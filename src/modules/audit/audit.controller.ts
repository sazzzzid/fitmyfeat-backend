import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { AuditService } from './audit.service.js';

class AuditQueryDto {
  @IsOptional()
  @Allow()
  category?: string;

  @IsOptional()
  @Allow()
  gymId?: string;

  @IsOptional()
  @Allow()
  result?: string;
}

@Controller('audit')
@RequirePermission('view_dashboard')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('logs')
  logs(@Query() query: AuditQueryDto) {
    return this.audit.logs(query);
  }

  @Get('logins')
  logins(@Query() query: AuditQueryDto) {
    return this.audit.logins(query);
  }

  @Get('alerts')
  alerts() {
    return this.audit.alerts();
  }

  @Get('sessions')
  sessions() {
    return this.audit.sessions();
  }

  @Post('sessions/:id/revoke')
  @HttpCode(200)
  @RequirePermission('manage_users')
  revoke(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.audit.revokeSession(user.id, id);
  }

  @Get('api-access')
  apiAccess() {
    return this.audit.apiAccess();
  }

  @Get('data-access')
  dataAccess() {
    return this.audit.dataAccess();
  }

  @Get('organizations/:id/activity')
  organization(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.audit.organizationActivity(user.id, id);
  }

  @Get('users/:id/logins')
  userLogins(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.audit.userLogins(user.id, id);
  }
}
