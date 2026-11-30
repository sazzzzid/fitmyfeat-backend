import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { ContentBodyDto, TicketBodyDto, TicketQueryDto } from './dto/support.dto.js';
import { SupportService } from './support.service.js';

@Controller('support')
@RequirePermission('review_gyms')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get('tickets')
  tickets(@Query() query: TicketQueryDto) {
    return this.support.tickets(query);
  }

  @Post('tickets')
  @HttpCode(201)
  createTicket(@CurrentUser() user: AuthenticatedUser, @Body() body: TicketBodyDto) {
    return this.support.createTicket(user.id, body);
  }

  @Get('tickets/:id')
  ticket(@Param('id') id: string) {
    return this.support.ticket(id);
  }

  @Patch('tickets/:id')
  @HttpCode(200)
  updateTicket(@Param('id') id: string, @Body() body: TicketBodyDto) {
    return this.support.updateTicket(id, body);
  }

  @Post('tickets/:id/assign')
  @HttpCode(200)
  assign(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: TicketBodyDto,
  ) {
    return this.support.assignTicket(id, user.id, body);
  }

  @Post('tickets/:id/notes')
  @HttpCode(201)
  note(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser, @Body() body: TicketBodyDto) {
    return this.support.addNote(id, user.id, body);
  }

  @Get('organizations/:id/history')
  history(@Param('id') id: string) {
    return this.support.history(id);
  }

  @Get('organizations/:id/onboarding')
  onboarding(@Param('id') id: string) {
    return this.support.onboarding(id);
  }

  @Put('organizations/:id/onboarding')
  @HttpCode(200)
  saveOnboarding(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ContentBodyDto,
  ) {
    return this.support.saveOnboarding(id, user.id, body);
  }

  @Get('announcements')
  announcements() {
    return this.support.announcements();
  }

  @Post('announcements')
  @HttpCode(201)
  createAnnouncement(@CurrentUser() user: AuthenticatedUser, @Body() body: ContentBodyDto) {
    return this.support.createAnnouncement(user.id, body);
  }

  @Post('announcements/:id/publish')
  @HttpCode(200)
  publishAnnouncement(@Param('id') id: string) {
    return this.support.publishAnnouncement(id);
  }

  @Get('notifications')
  notifications() {
    return this.support.notifications();
  }

  @Post('notifications')
  @HttpCode(201)
  createNotification(@CurrentUser() user: AuthenticatedUser, @Body() body: ContentBodyDto) {
    return this.support.createNotification(user.id, body);
  }

  @Get('release-notes')
  releaseNotes() {
    return this.support.releaseNotes();
  }

  @Post('release-notes')
  @HttpCode(201)
  createRelease(@CurrentUser() user: AuthenticatedUser, @Body() body: ContentBodyDto) {
    return this.support.createRelease(user.id, body);
  }

  @Post('release-notes/:id/publish')
  @HttpCode(200)
  publishRelease(@Param('id') id: string) {
    return this.support.publishRelease(id);
  }

  @Get('articles')
  articles() {
    return this.support.articles();
  }

  @Post('articles')
  @HttpCode(201)
  createArticle(@CurrentUser() user: AuthenticatedUser, @Body() body: ContentBodyDto) {
    return this.support.createArticle(user.id, body);
  }

  @Patch('articles/:code')
  @HttpCode(200)
  updateArticle(@Param('code') code: string, @Body() body: ContentBodyDto) {
    return this.support.updateArticle(code, body);
  }

  @Get('feedback')
  feedback() {
    return this.support.feedback();
  }

  @Post('feedback')
  @HttpCode(201)
  createFeedback(@CurrentUser() user: AuthenticatedUser, @Body() body: ContentBodyDto) {
    return this.support.createFeedback(user.id, body);
  }

  @Patch('feedback/:id')
  @HttpCode(200)
  updateFeedback(@Param('id') id: string, @Body() body: ContentBodyDto) {
    return this.support.updateFeedback(id, body);
  }
}
