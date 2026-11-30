import { Controller, Get, Param, Query } from '@nestjs/common';
import { Allow, IsOptional } from 'class-validator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { OnboardingService } from './onboarding.service.js';

class OnboardingQueryDto {
  @IsOptional()
  @Allow()
  complete?: string;
}

@Controller('onboarding')
@RequirePermission('review_gyms')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  list(@Query() query: OnboardingQueryDto) {
    return this.onboarding.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.onboarding.get(id);
  }
}
