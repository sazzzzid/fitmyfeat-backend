import { Module } from '@nestjs/common';
import { PlatformRolesController } from './platform-roles.controller.js';
import { PlatformRolesService } from './platform-roles.service.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';

@Module({
  controllers: [RolesController, PlatformRolesController],
  providers: [RolesService, PlatformRolesService],
  exports: [RolesService],
})
export class RolesModule {}
