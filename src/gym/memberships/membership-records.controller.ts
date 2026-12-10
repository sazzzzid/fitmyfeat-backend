import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../app/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { AssignMembershipDto } from '../members/dto/index.js';
import { MembershipRecordsService } from './membership-records.service.js';

class MembershipActionDto {
  @IsOptional() @Allow() days?: unknown;
  @IsOptional() @Allow() reason?: unknown;
}

@Controller()
export class MembershipRecordsController {
  constructor(private readonly records: MembershipRecordsService) {}

  @Get('memberships/expired')
  @RequireMemberAccess('view', 'membership_management')
  expired(@CurrentUser() user: AuthenticatedUser) {
    return this.records.expired(user.id);
  }

  @Get('memberships/cancellations')
  @RequireMemberAccess('view', 'membership_management')
  cancellations(@CurrentUser() user: AuthenticatedUser) {
    return this.records.cancellations(user.id);
  }

  @Post('membership-cancellations/:id/approve')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'membership_management')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.decide(user.id, id, true);
  }

  @Post('membership-cancellations/:id/reject')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'membership_management')
  reject(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.decide(user.id, id, false);
  }

  @Post('members/:id/membership/extend')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'membership_management')
  extend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: MembershipActionDto,
  ) {
    return this.records.extend(user.id, id, body);
  }

  @Post('members/:id/membership/upgrade')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'membership_management')
  upgrade(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AssignMembershipDto,
  ) {
    return this.records.changePlan(user.id, id, body, 'upgrade');
  }

  @Post('members/:id/membership/downgrade')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'membership_management')
  downgrade(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AssignMembershipDto,
  ) {
    return this.records.changePlan(user.id, id, body, 'downgrade');
  }

  @Post('members/:id/membership/cancellation')
  @HttpCode(201)
  @RequireMemberAccess('manage', 'membership_management')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: MembershipActionDto,
  ) {
    return this.records.requestCancellation(user.id, id, body);
  }

  @Get('members/:id/membership/history')
  @RequireMemberAccess('view', 'membership_management')
  history(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.history(user.id, id);
  }
}
