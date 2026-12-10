import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Authenticated } from '../../../shared/http/decorators/authenticated.decorator.js';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import { UpdateGymPermissionDto } from './dto/update-gym-permission.dto.js';
import { GymPermissionsService } from './gym-permissions.service.js';

@Controller('admin/gyms')
export class GymPermissionsController {
  constructor(private readonly permissions: GymPermissionsService) {}

  @Get(':gymId/permissions/audit')
  @Authenticated()
  audit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.permissions.audit(user.id, gymId, query);
  }

  @Get(':gymId/permissions')
  @Authenticated()
  list(@CurrentUser() user: AuthenticatedUser, @Param('gymId') gymId: string) {
    return this.permissions.list(user.id, gymId);
  }

  @Patch(':gymId/permissions')
  @Authenticated()
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: UpdateGymPermissionDto,
  ) {
    return this.permissions.update(user.id, gymId, body.permission, body.enabled);
  }
}
