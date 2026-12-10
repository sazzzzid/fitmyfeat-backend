import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { Public } from '../../../shared/http/decorators/public.decorator.js';
import { RequireGymFeature } from '../../../app/decorators/require-gym-feature.decorator.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import type { GalleryFile } from './gallery-image.js';
import { GymWebsiteService } from './gym-website.service.js';

class WebsiteDto {
  @IsOptional() @Allow() headline?: unknown;
  @IsOptional() @Allow() intro?: unknown;
  @IsOptional() @Allow() about?: unknown;
  @IsOptional() @Allow() phone?: unknown;
  @IsOptional() @Allow() email?: unknown;
  @IsOptional() @Allow() address?: unknown;
  @IsOptional() @Allow() mapsUrl?: unknown;
  @IsOptional() @Allow() seoTitle?: unknown;
  @IsOptional() @Allow() seoDescription?: unknown;
  @IsOptional() @Allow() enquiriesEnabled?: unknown;
  @IsOptional() @Allow() trialsEnabled?: unknown;
  @IsOptional() @Allow() showPlans?: unknown;
  @IsOptional() @Allow() facilities?: unknown;
  @IsOptional() @Allow() trainerIds?: unknown;
  @IsOptional() @Allow() productIds?: unknown;
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() quote?: unknown;
  @IsOptional() @Allow() templateCode?: unknown;
  @IsOptional() @Allow() published?: unknown;
  @IsOptional() @Allow() domain?: unknown;
  @IsOptional() @Allow() subdomain?: unknown;
  @IsOptional() @Allow() fullName?: unknown;
  @IsOptional() @Allow() contact?: unknown;
  @IsOptional() @Allow() trialOn?: unknown;
  @IsOptional() @Allow() note?: unknown;
}

@Controller()
@RequireGymFeature('gym_website')
export class GymWebsiteController {
  constructor(private readonly website: GymWebsiteService) {}

  @Get('gyms/me/website')
  editor(@CurrentUser() user: AuthenticatedUser) {
    return this.website.editor(user.id);
  }

  @Put('gyms/me/website/content')
  @HttpCode(200)
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: WebsiteDto) {
    return this.website.saveContent(user.id, body);
  }

  @Get('gyms/me/website/templates')
  templates(@CurrentUser() user: AuthenticatedUser) {
    return this.website.templates(user.id);
  }

  @Put('gyms/me/website/template')
  @HttpCode(200)
  template(@CurrentUser() user: AuthenticatedUser, @Body() body: WebsiteDto) {
    return this.website.chooseTemplate(user.id, body);
  }

  @Post('gyms/me/website/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthenticatedUser) {
    return this.website.publish(user.id, true);
  }

  @Post('gyms/me/website/unpublish')
  @HttpCode(200)
  unpublish(@CurrentUser() user: AuthenticatedUser) {
    return this.website.publish(user.id, false);
  }

  @Put('gyms/me/website/domain')
  @HttpCode(200)
  domain(@CurrentUser() user: AuthenticatedUser, @Body() body: WebsiteDto) {
    return this.website.mapDomain(user.id, body);
  }

  @Post('gyms/me/website/domain/verify')
  @HttpCode(200)
  verify(@CurrentUser() user: AuthenticatedUser) {
    return this.website.verifyDomain(user.id);
  }

  @Post('gyms/me/website/domain/activate')
  @HttpCode(200)
  activate(@CurrentUser() user: AuthenticatedUser) {
    return this.website.activateDomain(user.id);
  }

  @Post('gyms/me/website/domain/deactivate')
  @HttpCode(200)
  deactivate(@CurrentUser() user: AuthenticatedUser) {
    return this.website.deactivateDomain(user.id);
  }

  @Delete('gyms/me/website/domain')
  @HttpCode(200)
  removeDomain(@CurrentUser() user: AuthenticatedUser) {
    return this.website.removeDomain(user.id);
  }

  @Post('gyms/me/website/gallery')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('image'))
  gallery(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: GalleryFile | undefined) {
    return this.website.addImage(user.id, file);
  }

  @Get('gyms/me/website/gallery/:id')
  ownedImage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.website.openOwnedImage(user.id, id);
  }

  @Delete('gyms/me/website/gallery/:id')
  @HttpCode(200)
  removeImage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.website.removeImage(user.id, id);
  }

  @Post('gyms/me/website/testimonials')
  @HttpCode(201)
  quote(@CurrentUser() user: AuthenticatedUser, @Body() body: WebsiteDto) {
    return this.website.addQuote(user.id, body);
  }

  @Delete('gyms/me/website/testimonials/:id')
  @HttpCode(200)
  removeQuote(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.website.removeQuote(user.id, id);
  }

  @Get('website-pages/:subdomain')
  @Public()
  page(@Param('subdomain') subdomain: string) {
    return this.website.page(subdomain);
  }

  @Get('website-pages/:subdomain/gallery/:id')
  @Public()
  image(@Param('subdomain') subdomain: string, @Param('id') id: string) {
    return this.website.openPublicImage(subdomain, id);
  }

  @Post('website-trials')
  @Public()
  @HttpCode(201)
  trial(@Body() body: WebsiteDto) {
    return this.website.trial(body);
  }
}
