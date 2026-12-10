import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../app/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { QUERY_INVALID } from '../../shared/http/pagination/list-query.js';
import { AttendanceService } from './attendance.service.js';

class AttendanceDto {
  @IsOptional() @Allow() memberId?: unknown;
  @IsOptional() @Allow() code?: unknown;
  @IsOptional() @Allow() checkedInAt?: unknown;
  @IsOptional() @Allow() checkedOutAt?: unknown;
  @IsOptional() @Allow() note?: unknown;
}

class AttendanceQueryDto {
  @IsOptional() @IsString({ message: QUERY_INVALID }) memberId?: string;
  @IsOptional() @IsString({ message: QUERY_INVALID }) day?: string;
  @IsOptional() @IsString({ message: QUERY_INVALID }) month?: string;
}

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  @RequireMemberAccess('view', 'attendance')
  history(@CurrentUser() user: AuthenticatedUser, @Query() query: AttendanceQueryDto) {
    return this.attendance.history(user.id, query.memberId, query.day);
  }

  @Get('reports/daily')
  @RequireMemberAccess('view', 'attendance')
  daily(@CurrentUser() user: AuthenticatedUser, @Query() query: AttendanceQueryDto) {
    return this.attendance.daily(user.id, query.day);
  }

  @Get('reports/monthly')
  @RequireMemberAccess('view', 'attendance')
  monthly(@CurrentUser() user: AuthenticatedUser, @Query() query: AttendanceQueryDto) {
    return this.attendance.monthly(user.id, query.month);
  }

  @Get('alerts')
  @RequireMemberAccess('view', 'attendance')
  alerts(@CurrentUser() user: AuthenticatedUser) {
    return this.attendance.alerts(user.id);
  }

  @Post('check-in')
  @HttpCode(201)
  @RequireMemberAccess('create', 'attendance')
  checkIn(@CurrentUser() user: AuthenticatedUser, @Body() body: AttendanceDto) {
    return this.attendance.checkIn(user.id, typeof body.memberId === 'string' ? body.memberId : '');
  }

  @Post('qr')
  @HttpCode(201)
  @RequireMemberAccess('create', 'attendance')
  qr(@CurrentUser() user: AuthenticatedUser, @Body() body: AttendanceDto) {
    return this.attendance.checkInQr(user.id, body);
  }

  @Post('check-out')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'attendance')
  checkOut(@CurrentUser() user: AuthenticatedUser, @Body() body: AttendanceDto) {
    return this.attendance.checkOut(user.id, typeof body.memberId === 'string' ? body.memberId : '');
  }

  @Patch(':id')
  @HttpCode(200)
  @RequireMemberAccess('manage', 'attendance')
  correct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AttendanceDto,
  ) {
    return this.attendance.correct(user.id, id, body);
  }
}
