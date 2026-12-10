import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import {
  AssignSubscriptionDto,
  ChangeSubscriptionDto,
} from './dto/assign-subscription.dto.js';
import { SubscriptionAdminService } from './subscription-admin.service.js';

@Controller('organizations')
export class SubscriptionAdminController {
  constructor(private readonly subscriptions: SubscriptionAdminService) {}

  @Get(':id/subscriptions')
  @RequirePermission('manage_subscriptions')
  history(@Param('id') id: string) {
    return this.subscriptions.history(id);
  }

  @Post(':id/subscription')
  @HttpCode(201)
  @RequirePermission('manage_subscriptions')
  assign(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignSubscriptionDto,
  ) {
    return this.subscriptions.assign(id, dto, user.id);
  }

  @Post(':id/subscription/change')
  @HttpCode(200)
  @RequirePermission('manage_subscriptions')
  change(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeSubscriptionDto,
  ) {
    return this.subscriptions.change(id, dto, user.id);
  }

  @Post(':id/subscription/suspend')
  @HttpCode(200)
  @RequirePermission('manage_subscriptions')
  suspend(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.subscriptions.suspend(id, user.id);
  }

  @Post(':id/subscription/resume')
  @HttpCode(200)
  @RequirePermission('manage_subscriptions')
  resume(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.subscriptions.resume(id, user.id);
  }
}
