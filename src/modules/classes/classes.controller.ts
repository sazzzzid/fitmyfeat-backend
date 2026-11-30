import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../common/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { CLASS_INVALID } from './class-rules.js';
import { ClassesService } from './classes.service.js';

class ClassDto {
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() description?: unknown;
  @IsOptional() @Allow() capacity?: unknown;
  @IsOptional() @Allow() trainerId?: unknown;
  @IsOptional() @Allow() active?: unknown;
  @IsOptional() @Allow() slots?: unknown;
  @IsOptional() @Allow() memberId?: unknown;
  @IsOptional() @Allow() status?: unknown;
}

class DayQueryDto {
  @IsOptional() @IsString({ message: CLASS_INVALID }) day?: string;
}

class RangeQueryDto {
  @IsOptional() @IsString({ message: CLASS_INVALID }) from?: string;
  @IsOptional() @IsString({ message: CLASS_INVALID }) to?: string;
}

@Controller()
export class ClassesController {
  constructor(private readonly classes: ClassesService) {}

  @Get('classes/reports')
  @RequireMemberAccess('view')
  report(@CurrentUser() user: AuthenticatedUser, @Query() query: RangeQueryDto) {
    return this.classes.report(user.id, query.from, query.to);
  }

  @Get('classes')
  @RequireMemberAccess('view')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.list(user.id);
  }

  @Post('classes')
  @HttpCode(201)
  @RequireMemberAccess('create')
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: ClassDto) {
    return this.classes.create(user.id, body);
  }

  @Patch('classes/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: ClassDto) {
    return this.classes.update(user.id, id, body);
  }

  @Put('classes/:id/schedule')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  schedule(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: ClassDto) {
    return this.classes.schedule(user.id, id, body);
  }

  @Get('class-sessions')
  @RequireMemberAccess('view')
  sessions(@CurrentUser() user: AuthenticatedUser, @Query() query: DayQueryDto) {
    return this.classes.sessions(user.id, query.day);
  }

  @Get('class-sessions/:id/bookings')
  @RequireMemberAccess('view')
  bookings(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.classes.bookings(user.id, id);
  }

  @Post('class-sessions/:id/bookings')
  @HttpCode(201)
  @RequireMemberAccess('create')
  book(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: ClassDto) {
    return this.classes.book(user.id, id, body);
  }

  @Post('class-bookings/:id/approve')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.classes.approve(user.id, id);
  }

  @Post('class-bookings/:id/cancel')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.classes.cancel(user.id, id);
  }

  @Patch('class-bookings/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  participate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: ClassDto) {
    return this.classes.participate(user.id, id, body);
  }
}
