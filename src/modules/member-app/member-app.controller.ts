import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { APP_INVALID } from './member-app-rules.js';
import { MemberAppService } from './member-app.service.js';

class AppDto {
  @IsOptional() @Allow() appName?: unknown;
  @IsOptional() @Allow() primaryColor?: unknown;
  @IsOptional() @Allow() accentColor?: unknown;
  @IsOptional() @Allow() workouts?: unknown;
  @IsOptional() @Allow() diet?: unknown;
  @IsOptional() @Allow() membership?: unknown;
  @IsOptional() @Allow() attendance?: unknown;
  @IsOptional() @Allow() announcements?: unknown;
  @IsOptional() @Allow() communication?: unknown;
  @IsOptional() @Allow() showInstructions?: unknown;
  @IsOptional() @Allow() showMedia?: unknown;
  @IsOptional() @Allow() showPortions?: unknown;
  @IsOptional() @Allow() showPrice?: unknown;
  @IsOptional() @Allow() showBenefits?: unknown;
  @IsOptional() @Allow() showExpiry?: unknown;
  @IsOptional() @Allow() qrEnabled?: unknown;
  @IsOptional() @Allow() welcomeTitle?: unknown;
  @IsOptional() @Allow() welcomeBody?: unknown;
  @IsOptional() @Allow() supportNote?: unknown;
  @IsOptional() @Allow() title?: unknown;
  @IsOptional() @Allow() body?: unknown;
  @IsOptional() @Allow() published?: unknown;
  @IsOptional() @Allow() memberId?: unknown;
}

class MemberQueryDto {
  @IsOptional() @IsString({ message: APP_INVALID }) memberId?: string;
}

@Controller('member-app')
@RequirePermission('manage_gym_setup')
export class MemberAppController {
  constructor(private readonly app: MemberAppService) {}

  @Get()
  settings(@CurrentUser() user: AuthenticatedUser) {
    return this.app.settings(user.id);
  }

  @Put('branding')
  @HttpCode(200)
  branding(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveBranding(user.id, body);
  }

  @Put('modules')
  @HttpCode(200)
  modules(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveModules(user.id, body);
  }

  @Put('workout')
  @HttpCode(200)
  workout(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveWorkout(user.id, body);
  }

  @Put('diet')
  @HttpCode(200)
  diet(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveDiet(user.id, body);
  }

  @Put('membership')
  @HttpCode(200)
  membership(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveMembership(user.id, body);
  }

  @Put('attendance')
  @HttpCode(200)
  attendance(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveAttendance(user.id, body);
  }

  @Put('content')
  @HttpCode(200)
  content(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.saveContent(user.id, body);
  }

  @Get('accounts')
  accounts(@CurrentUser() user: AuthenticatedUser) {
    return this.app.accounts(user.id);
  }

  @Post('accounts/:id/enable')
  @HttpCode(200)
  enable(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.app.setAccess(user.id, id, true);
  }

  @Post('accounts/:id/disable')
  @HttpCode(200)
  disable(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.app.setAccess(user.id, id, false);
  }

  @Get('announcements')
  announcements(@CurrentUser() user: AuthenticatedUser) {
    return this.app.announcements(user.id);
  }

  @Post('announcements')
  @HttpCode(201)
  addAnnouncement(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.addAnnouncement(user.id, body);
  }

  @Patch('announcements/:id')
  @HttpCode(200)
  updateAnnouncement(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: AppDto) {
    return this.app.updateAnnouncement(user.id, id, body);
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthenticatedUser) {
    return this.app.notifications(user.id);
  }

  @Post('notifications')
  @HttpCode(201)
  addNotification(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.addNotification(user.id, body);
  }

  @Get('messages')
  messages(@CurrentUser() user: AuthenticatedUser, @Query() query: MemberQueryDto) {
    return this.app.messages(user.id, query.memberId);
  }

  @Post('messages')
  @HttpCode(201)
  addMessage(@CurrentUser() user: AuthenticatedUser, @Body() body: AppDto) {
    return this.app.addMessage(user.id, body);
  }
}
