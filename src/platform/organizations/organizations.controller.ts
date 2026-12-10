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
import {
  AssignOwnerDto,
  CreateOrganizationDto,
  ListOrganizationsQueryDto,
  UpdateOrganizationDto,
} from './dto/organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @RequirePermission('review_gyms')
  list(@Query() query: ListOrganizationsQueryDto) {
    return this.organizations.list(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('review_gyms')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateOrganizationDto,
  ) {
    return this.organizations.create(user.id, body);
  }

  @Get(':id/history')
  @RequirePermission('review_gyms')
  history(@Param('id') id: string, @Query() query: PageQueryDto) {
    return this.organizations.history(id, query);
  }

  @Get(':id/branches')
  @RequirePermission('review_gyms')
  branches(@Param('id') id: string) {
    return this.organizations.branches(id);
  }

  @Get(':id')
  @RequirePermission('review_gyms')
  get(@Param('id') id: string) {
    return this.organizations.get(id);
  }

  @Patch(':id')
  @RequirePermission('review_gyms')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateOrganizationDto,
  ) {
    return this.organizations.update(user.id, id, body);
  }

  @Put(':id/owner')
  @RequirePermission('review_gyms')
  assignOwner(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AssignOwnerDto,
  ) {
    return this.organizations.assignOwner(user.id, id, body.ownerEmail);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  activate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.changeStatus(user.id, id, 'activate');
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.changeStatus(user.id, id, 'deactivate');
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  suspend(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.changeStatus(user.id, id, 'suspend');
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  restore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.changeStatus(user.id, id, 'restore');
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  archive(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.changeStatus(user.id, id, 'archive');
  }

  @Post(':id/verify')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  verify(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.verify(user.id, id);
  }

  @Post(':id/unverify')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  unverify(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.unverify(user.id, id);
  }
}
