import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../app/decorators/require-permission.decorator.js';
import { RequireGymFeature } from '../../app/decorators/require-gym-feature.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { Allow, IsOptional } from 'class-validator';
import { UpdateGymProfileDto, UpdateGymSetupDto } from './dto/index.js';
import { GymConfigurationService } from '../configuration/gym-configuration.service.js';
import type { LogoFile } from './gym-logo.js';
import { GymsService } from './gyms.service.js';

class GymConfigurationDto {
  @IsOptional() @Allow() phone?: unknown;
  @IsOptional() @Allow() publicEmail?: unknown;
  @IsOptional() @Allow() openingTime?: unknown;
  @IsOptional() @Allow() closingTime?: unknown;
  @IsOptional() @Allow() primaryColor?: unknown;
  @IsOptional() @Allow() accentColor?: unknown;
  @IsOptional() @Allow() policies?: unknown;
  @IsOptional() @Allow() facilities?: unknown;
  @IsOptional() @Allow() settings?: unknown;
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() holidayOn?: unknown;
  @IsOptional() @Allow() note?: unknown;
  @IsOptional() @Allow() address?: unknown;
  @IsOptional() @Allow() isPrimary?: unknown;
}

@Controller('gyms')
export class GymsController {
  constructor(
    private readonly gymsService: GymsService,
    private readonly configuration: GymConfigurationService,
  ) {}

  @Get('me')
  @RequirePermission('manage_gym_setup')
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.gymsService.getMine(user.id);
  }

  @Get('pending')
  @RequirePermission('review_gyms')
  listPending() {
    return this.gymsService.listPending();
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('create_gym')
  create(@CurrentUser() user: AuthenticatedUser) {
    return this.gymsService.create(user.id);
  }

  @Post('me/logo')
  @HttpCode(200)
  @RequirePermission('manage_gym_setup')
  @UseInterceptors(FileInterceptor('logo'))
  saveLogo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: LogoFile | undefined,
  ) {
    return this.gymsService.saveLogo(user.id, file);
  }

  @Patch('me/profile')
  @RequirePermission('manage_gym_setup')
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateGymProfileDto,
  ) {
    return this.gymsService.updateProfile(user.id, dto);
  }

  @Patch('me/setup')
  @RequirePermission('manage_gym_setup')
  updateSetup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateGymSetupDto,
  ) {
    return this.gymsService.updateSetup(user.id, dto);
  }

  @Post('me/complete-setup')
  @RequirePermission('manage_gym_setup')
  completeSetup(@CurrentUser() user: AuthenticatedUser) {
    return this.gymsService.completeSetup(user.id);
  }

  @Get('me/configuration')
  @RequireGymFeature('gym_settings')
  configurationFor(@CurrentUser() user: AuthenticatedUser) {
    return this.configuration.get(user.id);
  }

  @Put('me/configuration')
  @HttpCode(200)
  @RequireGymFeature('gym_settings')
  saveConfiguration(@CurrentUser() user: AuthenticatedUser, @Body() body: GymConfigurationDto) {
    return this.configuration.update(user.id, body);
  }

  @Post('me/configuration/logo')
  @HttpCode(200)
  @RequireGymFeature('gym_settings')
  @UseInterceptors(FileInterceptor('logo'))
  saveConfigurationLogo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: LogoFile | undefined,
  ) {
    return this.configuration.saveLogo(user.id, file);
  }

  @Post('me/holidays')
  @HttpCode(201)
  @RequireGymFeature('gym_settings')
  addHoliday(@CurrentUser() user: AuthenticatedUser, @Body() body: GymConfigurationDto) {
    return this.configuration.addHoliday(user.id, body);
  }

  @Delete('me/holidays/:id')
  @HttpCode(200)
  @RequireGymFeature('gym_settings')
  deleteHoliday(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.configuration.deleteHoliday(user.id, id);
  }

  @Post('me/branches')
  @HttpCode(201)
  @RequireGymFeature('gym_settings')
  addBranch(@CurrentUser() user: AuthenticatedUser, @Body() body: GymConfigurationDto) {
    return this.configuration.addBranch(user.id, body);
  }

  @Delete('me/branches/:id')
  @HttpCode(200)
  @RequireGymFeature('gym_settings')
  deleteBranch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.configuration.deleteBranch(user.id, id);
  }

  @Post(':id/activate')
  @RequirePermission('review_gyms')
  activate(@Param('id') id: string) {
    return this.gymsService.activate(id);
  }
}
