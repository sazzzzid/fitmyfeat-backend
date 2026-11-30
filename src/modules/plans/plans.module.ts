import { Module } from '@nestjs/common';
import { ModulesModule } from '../modules/modules.module.js';
import { WebsitesModule } from '../websites/websites.module.js';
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
