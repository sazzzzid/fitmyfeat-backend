import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../app/decorators/require-permission.decorator.js';
import { PageQueryDto } from '../../shared/http/pagination/page-query.dto.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { RegisterDto } from '../authentication/dto/register.dto.js';
import { AssignRoleDto, ListUsersQueryDto } from './dto/index.js';
import { AssignOrganizationDto, UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermission('manage_users')
  list(@Query() query: ListUsersQueryDto) {
    return this.usersService.list(query);
  }

  @Get('owners')
  @RequirePermission('manage_users')
  listOwners(@Query() query: ListUsersQueryDto) {
    return this.usersService.listOwners(query);
  }

  @Post('owners')
  @HttpCode(201)
  @RequirePermission('manage_users')
  createOwner(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: RegisterDto,
  ) {
    return this.usersService.createOwner(user.id, body.email, body.password);
  }

  @Put('role')
  @RequirePermission('manage_users')
  assignRole(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignRoleDto,
  ) {
    return this.usersService.assignRole(user.id, dto.email, dto.roleName);
  }

  @Get(':id/logins')
  @RequirePermission('manage_users')
  logins(@Param('id') id: string, @Query() query: PageQueryDto) {
    return this.usersService.logins(id, query);
  }

  @Get(':id/history')
  @RequirePermission('manage_users')
  history(@Param('id') id: string, @Query() query: PageQueryDto) {
    return this.usersService.history(id, query);
  }

  @Get(':id/sessions')
  @RequirePermission('manage_users')
  sessions(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.sessions(user.id, id);
  }

  @Post(':id/sessions/revoke-all')
  @HttpCode(200)
  @RequirePermission('manage_users')
  revokeAll(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.revokeAllSessions(user.id, id);
  }

  @Post(':id/sessions/:sessionId/revoke')
  @HttpCode(200)
  @RequirePermission('manage_users')
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
  ) {
    return this.usersService.revokeSession(user.id, id, sessionId);
  }

  @Get(':id')
  @RequirePermission('manage_users')
  get(@Param('id') id: string) {
    return this.usersService.get(id);
  }

  @Patch(':id')
  @RequirePermission('manage_users')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
  ) {
    return this.usersService.update(
      user.id,
      id,
      body.displayName,
      body.contact,
    );
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermission('manage_users')
  activate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.activate(user.id, id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermission('manage_users')
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.deactivate(user.id, id);
  }

  @Post(':id/lock')
  @HttpCode(200)
  @RequirePermission('manage_users')
  lock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.lock(user.id, id);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @RequirePermission('manage_users')
  unlock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.unlock(user.id, id);
  }

  @Post(':id/reset-access')
  @HttpCode(200)
  @RequirePermission('manage_users')
  resetAccess(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.resetAccess(user.id, id);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @RequirePermission('manage_users')
  verify(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.verify(user.id, id);
  }

  @Post(':id/unverify')
  @HttpCode(200)
  @RequirePermission('manage_users')
  unverify(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.usersService.unverify(user.id, id);
  }

  @Post(':id/organization')
  @HttpCode(200)
  @RequirePermission('manage_users')
  assignOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AssignOrganizationDto,
  ) {
    return this.usersService.assignOrganization(
      user.id,
      id,
      body.organizationId,
    );
  }
}
