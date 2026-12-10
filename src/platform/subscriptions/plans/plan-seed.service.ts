import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ModulesService } from '../../feature-management/feature-catalog/modules.service.js';
import { WebsitesService } from '../../../gym/website/domain-management/public.js';
import { PlansService } from './plans.service.js';

@Injectable()
export class PlanSeedService implements OnApplicationBootstrap {
  constructor(
    private readonly plansService: PlansService,
    private readonly modulesService: ModulesService,
    private readonly websitesService: WebsitesService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seed();
  }

  async seed(): Promise<void> {
    await this.plansService.seedDefaultPlans();
    await this.modulesService.seedDefaultModules();
    await this.websitesService.seedDefaults();
  }
}
