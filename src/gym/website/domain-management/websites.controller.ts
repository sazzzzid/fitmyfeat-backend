import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { RequirePermission } from '../../../app/decorators/require-permission.decorator.js';
import {
  CreateTemplateDto,
  CustomDomainDto,
  SubdomainDto,
  UpdateGymWebsiteDto,
  UpdateTemplateDto,
  UpdateWebsiteSettingsDto,
} from './dto/website.dto.js';
import { WebsitesService } from './websites.service.js';

@Controller()
export class WebsitesController {
  constructor(private readonly websites: WebsitesService) {}

  @Get('website/settings')
  @RequirePermission('review_gyms')
  getSettings() {
    return this.websites.getSettings();
  }

  @Put('website/settings')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  updateSettings(@Body() dto: UpdateWebsiteSettingsDto) {
    return this.websites.updateSettings(dto);
  }

  @Get('website/templates')
  @RequirePermission('review_gyms')
  listTemplates() {
    return this.websites.listTemplates();
  }

  @Post('website/templates')
  @HttpCode(201)
  @RequirePermission('review_gyms')
  createTemplate(@Body() dto: CreateTemplateDto) {
    return this.websites.createTemplate(dto);
  }

  @Patch('website/templates/:code')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  updateTemplate(@Param('code') code: string, @Body() dto: UpdateTemplateDto) {
    return this.websites.updateTemplate(code, dto);
  }

  @Delete('website/templates/:code')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  removeTemplate(@Param('code') code: string) {
    return this.websites.removeTemplate(code);
  }

  @Get('organizations/:id/website')
  @RequirePermission('review_gyms')
  getForOrganization(@Param('id') id: string) {
    return this.websites.getForOrganization(id);
  }

  @Put('organizations/:id/website/subdomain')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  setSubdomain(@Param('id') id: string, @Body() dto: SubdomainDto) {
    return this.websites.setSubdomain(id, dto);
  }

  @Post('organizations/:id/website/subdomain/activate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  activateSubdomain(@Param('id') id: string) {
    return this.websites.activateSubdomain(id);
  }

  @Post('organizations/:id/website/subdomain/deactivate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  deactivateSubdomain(@Param('id') id: string) {
    return this.websites.deactivateSubdomain(id);
  }

  @Put('organizations/:id/website/domain')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  mapCustomDomain(@Param('id') id: string, @Body() dto: CustomDomainDto) {
    return this.websites.mapCustomDomain(id, dto);
  }

  @Post('organizations/:id/website/domain/verify')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  verifyCustomDomain(@Param('id') id: string) {
    return this.websites.verifyCustomDomain(id);
  }

  @Post('organizations/:id/website/domain/activate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  activateCustomDomain(@Param('id') id: string) {
    return this.websites.activateCustomDomain(id);
  }

  @Post('organizations/:id/website/domain/deactivate')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  deactivateCustomDomain(@Param('id') id: string) {
    return this.websites.deactivateCustomDomain(id);
  }

  @Delete('organizations/:id/website/domain')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  removeCustomDomain(@Param('id') id: string) {
    return this.websites.removeCustomDomain(id);
  }

  @Patch('organizations/:id/website')
  @HttpCode(200)
  @RequirePermission('review_gyms')
  updateOrganizationWebsite(@Param('id') id: string, @Body() dto: UpdateGymWebsiteDto) {
    return this.websites.updateOrganizationWebsite(id, dto);
  }
}
