import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import { GymOverviewService } from './gym-overview.service.js';

@Controller('gym')
export class GymOverviewController {
  constructor(private readonly overview: GymOverviewService) {}

  @Get('overview')
  @RequirePermission('manage_gym_setup')
  overviewFor(@CurrentUser() user: AuthenticatedUser) {
    return this.overview.overview(user.id);
  }
}
