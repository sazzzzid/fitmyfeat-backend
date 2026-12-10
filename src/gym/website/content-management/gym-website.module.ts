import { Module } from '@nestjs/common';
import { LeadsModule } from '../../leads/leads.module.js';
import { StaffModule } from '../../staff/staff.module.js';
import { WebsitesModule } from '../domain-management/websites.module.js';
import { GymWebsiteController } from './gym-website.controller.js';
import { GymWebsiteService } from './gym-website.service.js';

@Module({
  imports: [StaffModule, WebsitesModule, LeadsModule],
  controllers: [GymWebsiteController],
  providers: [GymWebsiteService],
})
export class GymWebsiteModule {}
