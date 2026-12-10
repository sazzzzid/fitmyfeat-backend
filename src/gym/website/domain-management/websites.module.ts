import { Module } from '@nestjs/common';
import { DnsLookup } from './dns-lookup.js';
import { WebsitesController } from './websites.controller.js';
import { WebsitesService } from './websites.service.js';

@Module({
  controllers: [WebsitesController],
  providers: [WebsitesService, DnsLookup],
  exports: [WebsitesService],
})
export class WebsitesModule {}
