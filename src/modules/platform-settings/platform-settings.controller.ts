import { Body, Controller, Get, HttpCode, Patch } from '@nestjs/common';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { UpdatePlatformSettingsDto } from './dto/update-platform-settings.dto.js';
import { PlatformSettingsService } from './platform-settings.service.js';

@Controller('platform-settings')
export class PlatformSettingsController {
  constructor(private readonly settings: PlatformSettingsService) {}

  @Get()
  @RequirePermission('manage_roles')
  get() {
    return this.settings.get();
  }

  @Patch()
  @HttpCode(200)
  @RequirePermission('manage_roles')
  update(@Body() dto: UpdatePlatformSettingsDto) {
    return this.settings.update(dto);
  }
}
