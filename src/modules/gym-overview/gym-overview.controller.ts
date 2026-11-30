import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../common/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { GymOverviewService } from './gym-overview.service.js';

@Controller('gym')
export class GymOverviewController {
  constructor(private readonly overview: GymOverviewService) {}

  @Get('overview')
  @RequireMemberAccess('view')
  overviewFor(@CurrentUser() user: AuthenticatedUser) {
    return this.overview.overview(user.id);
  }
}
