import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import {
  CreatePlatformRoleDto,
  SetRolePermissionDto,
  UpdatePermissionGroupDto,
  UpdatePlatformRoleDto,
} from './dto/platform-role.dto.js';
import { PlatformRolesService } from './platform-roles.service.js';

@Controller()
export class PlatformRolesController {
  constructor(private readonly roles: PlatformRolesService) {}

  @Get('platform-roles/audit')
  @RequirePermission('manage_roles')
  audit() {
    return this.roles.auditLog();
  }

  @Get('platform-roles')
  @RequirePermission('manage_roles')
  list() {
    return this.roles.list();
  }

  @Post('platform-roles')
  @HttpCode(201)
  @RequirePermission('manage_roles')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePlatformRoleDto) {
    return this.roles.create(user.id, dto);
  }

  @Patch('platform-roles/:name')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('name') name: string,
    @Body() dto: UpdatePlatformRoleDto,
  ) {
    return this.roles.update(user.id, name, dto);
  }

  @Delete('platform-roles/:name')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('name') name: string) {
    return this.roles.remove(user.id, name);
  }

  @Put('platform-roles/:name/permissions')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  setPermission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('name') name: string,
    @Body() dto: SetRolePermissionDto,
  ) {
    return this.roles.setPermission(user.id, name, dto);
  }

  @Post('platform-roles/:name/groups/:code')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  applyGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('name') name: string,
    @Param('code') code: string,
  ) {
    return this.roles.applyGroup(user.id, name, code);
  }

  @Get('permission-groups')
  @RequirePermission('manage_roles')
  listGroups() {
    return this.roles.listGroups();
  }

  @Put('permission-groups/:code')
  @HttpCode(200)
  @RequirePermission('manage_roles')
  updateGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('code') code: string,
    @Body() dto: UpdatePermissionGroupDto,
  ) {
    return this.roles.updateGroup(user.id, code, dto.permissions);
  }
}
