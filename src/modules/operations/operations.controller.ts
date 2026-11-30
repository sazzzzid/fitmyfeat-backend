import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import {
  BackupDto,
  ClientLogDto,
  DeploymentDto,
  IncidentDto,
  RestoreDto,
} from './dto/operations.dto.js';
import { OperationsService } from './operations.service.js';

@Controller('operations')
export class OperationsController {
  constructor(private readonly operations: OperationsService) {}

  @Get('monitoring')
  @RequirePermission('view_dashboard')
  monitoring() {
    return this.operations.monitoring();
  }

  @Get('environment')
  @RequirePermission('view_dashboard')
  environment() {
    return this.operations.environment();
  }

  @Get('security')
  @RequirePermission('view_dashboard')
  security() {
    return this.operations.security();
  }

  @Get('logs')
  @RequirePermission('view_dashboard')
  logs() {
    return this.operations.logs();
  }

  @Post('logs')
  @HttpCode(201)
  @RequirePermission('view_dashboard')
  createLog(@CurrentUser() user: AuthenticatedUser, @Body() body: ClientLogDto) {
    return this.operations.createLog(user.id, body);
  }

  @Get('jobs')
  @RequirePermission('view_dashboard')
  jobs() {
    return this.operations.jobs();
  }

  @Get('backups')
  @RequirePermission('view_dashboard')
  backups() {
    return this.operations.backups();
  }

  @Post('backups')
  @HttpCode(201)
  @RequirePermission('manage_roles')
  createBackup(@CurrentUser() user: AuthenticatedUser, @Body() body: BackupDto) {
    return this.operations.createBackup(user.id, body);
  }

  @Get('restores')
  @RequirePermission('view_dashboard')
  restores() {
    return this.operations.restores();
  }

  @Post('restores')
  @HttpCode(201)
  @RequirePermission('manage_roles')
  createRestore(@CurrentUser() user: AuthenticatedUser, @Body() body: RestoreDto) {
    return this.operations.createRestore(user.id, body);
  }

  @Post('restores/:id/reject')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  rejectRestore(@Param('id') id: string) {
    return this.operations.rejectRestore(id);
  }

  @Post('restores/:id/complete')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  completeRestore(@Param('id') id: string) {
    return this.operations.completeRestore(id);
  }

  @Get('deployments')
  @RequirePermission('view_dashboard')
  deployments() {
    return this.operations.deployments();
  }

  @Post('deployments')
  @HttpCode(201)
  @RequirePermission('manage_roles')
  createDeployment(@CurrentUser() user: AuthenticatedUser, @Body() body: DeploymentDto) {
    return this.operations.createDeployment(user.id, body);
  }

  @Get('incidents')
  @RequirePermission('view_dashboard')
  incidents() {
    return this.operations.incidents();
  }

  @Post('incidents')
  @HttpCode(201)
  @RequirePermission('manage_roles')
  createIncident(@CurrentUser() user: AuthenticatedUser, @Body() body: IncidentDto) {
    return this.operations.createIncident(user.id, body);
  }

  @Post('incidents/:id/resolve')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  resolveIncident(@Param('id') id: string) {
    return this.operations.resolveIncident(id);
  }
}
