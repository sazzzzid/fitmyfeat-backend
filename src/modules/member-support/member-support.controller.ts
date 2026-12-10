import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../common/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { SUPPORT_INVALID } from './member-support-rules.js';
import { MemberSupportService } from './member-support.service.js';

class SupportDto {
  @IsOptional() @Allow() memberId?: unknown;
  @IsOptional() @Allow() kind?: unknown;
  @IsOptional() @Allow() subject?: unknown;
  @IsOptional() @Allow() body?: unknown;
  @IsOptional() @Allow() priority?: unknown;
  @IsOptional() @Allow() status?: unknown;
  @IsOptional() @Allow() resolution?: unknown;
  @IsOptional() @Allow() rating?: unknown;
  @IsOptional() @Allow() staffId?: unknown;
  @IsOptional() @Allow() title?: unknown;
  @IsOptional() @Allow() published?: unknown;
}

class TicketQueryDto {
  @IsOptional() @IsString({ message: SUPPORT_INVALID }) status?: string;
  @IsOptional() @IsString({ message: SUPPORT_INVALID }) kind?: string;
}

@Controller('member-support')
export class MemberSupportController {
  constructor(private readonly support: MemberSupportService) {}

  @Get('tickets')
  @RequireMemberAccess('view', 'member_support')
  tickets(@CurrentUser() user: AuthenticatedUser, @Query() query: TicketQueryDto) {
    return this.support.issues(user.id, query.status, query.kind);
  }

  @Post('tickets')
  @HttpCode(201)
  @RequireMemberAccess('create', 'member_support')
  addTicket(@CurrentUser() user: AuthenticatedUser, @Body() body: SupportDto) {
    return this.support.addIssue(user.id, body);
  }

  @Get('tickets/:id')
  @RequireMemberAccess('view', 'member_support')
  ticket(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.support.issue(user.id, id);
  }

  @Patch('tickets/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'member_support')
  updateTicket(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: SupportDto) {
    return this.support.updateIssue(user.id, id, body);
  }

  @Post('tickets/:id/resolve')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'member_support')
  resolve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: SupportDto) {
    return this.support.resolve(user.id, id, body);
  }

  @Post('tickets/:id/notes')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'member_support')
  note(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: SupportDto) {
    return this.support.addNote(user.id, id, body);
  }

  @Get('feedback')
  @RequireMemberAccess('view', 'member_support')
  feedback(@CurrentUser() user: AuthenticatedUser) {
    return this.support.feedback(user.id);
  }

  @Post('feedback')
  @HttpCode(201)
  @RequireMemberAccess('create', 'member_support')
  addFeedback(@CurrentUser() user: AuthenticatedUser, @Body() body: SupportDto) {
    return this.support.addFeedback(user.id, body);
  }

  @Post('feedback/:id/review')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'member_support')
  review(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.support.reviewFeedback(user.id, id);
  }

  @Get('trainer-messages')
  @RequireMemberAccess('view', 'member_support')
  messages(@CurrentUser() user: AuthenticatedUser) {
    return this.support.trainerMessages(user.id);
  }

  @Post('trainer-messages')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'member_support')
  addMessage(@CurrentUser() user: AuthenticatedUser, @Body() body: SupportDto) {
    return this.support.addTrainerMessage(user.id, body);
  }

  @Get('announcements')
  @RequireMemberAccess('view', 'member_support')
  notices(@CurrentUser() user: AuthenticatedUser) {
    return this.support.notices(user.id);
  }

  @Post('announcements')
  @HttpCode(201)
  @RequireMemberAccess('create', 'member_support')
  addNotice(@CurrentUser() user: AuthenticatedUser, @Body() body: SupportDto) {
    return this.support.addNotice(user.id, body);
  }

  @Patch('announcements/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'member_support')
  updateNotice(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: SupportDto) {
    return this.support.updateNotice(user.id, id, body);
  }
}
