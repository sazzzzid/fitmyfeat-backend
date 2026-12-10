import { Module } from '@nestjs/common';
import { ModulesModule } from '../../feature-management/feature-catalog/modules.module.js';
import { WebsitesModule } from '../../../gym/website/domain-management/public.js';
import { PlanSeedService } from './plan-seed.service.js';
import { PlansController } from './plans.controller.js';
import { PlansService } from './plans.service.js';

@Module({
  imports: [ModulesModule, WebsitesModule],
  controllers: [PlansController],
  providers: [PlansService, PlanSeedService],
  exports: [PlansService, PlanSeedService],
})
export class PlansModule {}
