import { Module } from '@nestjs/common';
import { PlatformPolicyGuard } from './platform-policy.guard.js';
import { PlatformSettingsController } from './platform-settings.controller.js';
import { PlatformSettingsService } from './platform-settings.service.js';

@Module({
  controllers: [PlatformSettingsController],
  providers: [PlatformSettingsService, PlatformPolicyGuard],
  exports: [PlatformSettingsService, PlatformPolicyGuard],
})
export class PlatformSettingsModule {}
