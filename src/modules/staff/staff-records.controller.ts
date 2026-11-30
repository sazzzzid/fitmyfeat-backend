import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { STAFF_VALUES_INVALID } from './staff-values.js';
import { StaffRecordsService } from './staff-records.service.js';

class StaffRecordDto {
  @IsOptional() @Allow() phone?: unknown;
  @IsOptional() @Allow() bio?: unknown;
  @IsOptional() @Allow() shifts?: unknown;
  @IsOptional() @Allow() day?: unknown;
  @IsOptional() @Allow() status?: unknown;
  @IsOptional() @Allow() startsOn?: unknown;
  @IsOptional() @Allow() endsOn?: unknown;
  @IsOptional() @Allow() reason?: unknown;
  @IsOptional() @Allow() staffId?: unknown;
}

class DayQueryDto {
  @IsOptional()
  @IsString({ message: STAFF_VALUES_INVALID })
  day?: string;
}

@Controller()
@RequirePermission('manage_staff')
export class StaffRecordsController {
  constructor(private readonly records: StaffRecordsService) {}

  @Get('staff/trainers')
  trainers(@CurrentUser() user: AuthenticatedUser) {
    return this.records.roster(user.id, 'trainer');
  }

  @Get('staff/reception')
  reception(@CurrentUser() user: AuthenticatedUser) {
    return this.records.roster(user.id, 'reception');
  }

  @Get('staff/managers')
  managers(@CurrentUser() user: AuthenticatedUser) {
    return this.records.roster(user.id, 'manager');
  }

  @Get('staff/attendance')
  attendance(@CurrentUser() user: AuthenticatedUser, @Query() query: DayQueryDto) {
    return this.records.attendance(user.id, query.day);
  }

  @Get('staff/:id/profile')
  profile(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.profile(user.id, id);
  }

  @Patch('staff/:id/profile')
  @HttpCode(200)
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: StaffRecordDto,
  ) {
    return this.records.updateProfile(user.id, id, body);
  }

  @Put('staff/:id/shifts')
  @HttpCode(200)
  shifts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: StaffRecordDto,
  ) {
    return this.records.replaceShifts(user.id, id, body);
  }

  @Post('staff/:id/attendance')
  @HttpCode(200)
  markAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: StaffRecordDto,
  ) {
    return this.records.markAttendance(user.id, id, body);
  }

  @Post('staff/:id/leave')
  @HttpCode(201)
  leave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: StaffRecordDto,
  ) {
    return this.records.requestLeave(user.id, id, body);
  }

  @Post('staff-leave/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.decideLeave(user.id, id, true);
  }

  @Post('staff-leave/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.decideLeave(user.id, id, false);
  }

  @Put('members/:id/trainer')
  @HttpCode(200)
  assignTrainer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: StaffRecordDto,
  ) {
    return this.records.assignTrainer(user.id, id, body);
  }

  @Delete('members/:id/trainer')
  @HttpCode(200)
  clearTrainer(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.clearTrainer(user.id, id);
  }
}
