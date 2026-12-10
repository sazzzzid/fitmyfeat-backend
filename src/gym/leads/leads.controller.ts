import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { Public } from '../../shared/http/decorators/public.decorator.js';
import { RequireMemberAccess } from '../../app/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { LEAD_INVALID } from './lead-rules.js';
import { LeadsService } from './leads.service.js';

class LeadDto {
  @IsOptional() @Allow() fullName?: unknown;
  @IsOptional() @Allow() contact?: unknown;
  @IsOptional() @Allow() source?: unknown;
  @IsOptional() @Allow() note?: unknown;
  @IsOptional() @Allow() subdomain?: unknown;
  @IsOptional() @Allow() stage?: unknown;
  @IsOptional() @Allow() lostReason?: unknown;
  @IsOptional() @Allow() memberId?: unknown;
  @IsOptional() @Allow() staffId?: unknown;
  @IsOptional() @Allow() body?: unknown;
  @IsOptional() @Allow() dueOn?: unknown;
  @IsOptional() @Allow() trialOn?: unknown;
  @IsOptional() @Allow() status?: unknown;
}

class LeadQueryDto {
  @IsOptional() @IsString({ message: LEAD_INVALID }) stage?: string;
  @IsOptional() @IsString({ message: LEAD_INVALID }) source?: string;
}

@Controller()
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post('website-enquiries')
  @Public()
  @HttpCode(201)
  capture(@Body() body: LeadDto) {
    return this.leads.capture(body);
  }

  @Get('leads/reports/conversion')
  @RequireMemberAccess('view', 'leads')
  report(@CurrentUser() user: AuthenticatedUser) {
    return this.leads.report(user.id);
  }

  @Get('leads')
  @RequireMemberAccess('view', 'leads')
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: LeadQueryDto) {
    return this.leads.list(user.id, query.stage, query.source);
  }

  @Post('leads')
  @HttpCode(201)
  @RequireMemberAccess('create', 'leads')
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: LeadDto) {
    return this.leads.create(user.id, body);
  }

  @Get('leads/:id')
  @RequireMemberAccess('view', 'leads')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.leads.get(user.id, id);
  }

  @Patch('leads/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'leads')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.update(user.id, id, body);
  }

  @Put('leads/:id/assignee')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'leads')
  assign(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.assign(user.id, id, body);
  }

  @Post('leads/:id/notes')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'leads')
  note(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.addNote(user.id, id, body);
  }

  @Post('leads/:id/follow-ups')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'leads')
  followUp(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.addFollowUp(user.id, id, body);
  }

  @Post('lead-follow-ups/:id/complete')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'leads')
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.leads.completeFollowUp(user.id, id);
  }

  @Post('leads/:id/trials')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'leads')
  trial(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.addTrial(user.id, id, body);
  }

  @Patch('lead-trials/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'leads')
  updateTrial(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: LeadDto) {
    return this.leads.updateTrial(user.id, id, body);
  }

  @Get('leads/:id/history')
  @RequireMemberAccess('view', 'leads')
  history(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.leads.history(user.id, id);
  }
}
