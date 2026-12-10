import { Body, Controller, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { StaffRecordsService } from './staff-records.service.js';

class StaffRecordDto {
  @IsOptional() @Allow() phone?: unknown;
  @IsOptional() @Allow() bio?: unknown;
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
}
