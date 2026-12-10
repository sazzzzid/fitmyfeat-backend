import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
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
