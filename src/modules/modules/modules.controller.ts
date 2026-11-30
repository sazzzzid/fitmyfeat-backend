import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Put } from '@nestjs/common';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import {
  OrganizationModuleDto,
  PlanModuleDto,
  UpdateModuleDto,
} from './dto/module.dto.js';
import { ModulesService } from './modules.service.js';

@Controller()
export class ModulesController {
  constructor(private readonly modules: ModulesService) {}

  @Get('modules')
  @RequirePermission('manage_plans')
  list() {
    return this.modules.list();
  }

  @Patch('modules/:code')
  @HttpCode(200)
  @RequirePermission('manage_plans')
  update(@Param('code') code: string, @Body() dto: UpdateModuleDto) {
    return this.modules.update(code, dto);
  }

  @Put('modules/:code/plans/:planCode')
  @HttpCode(200)
  @RequirePermission('manage_plans')
  setPlanAccess(
    @Param('code') code: string,
    @Param('planCode') planCode: string,
    @Body() dto: PlanModuleDto,
  ) {
    return this.modules.setPlanAccess(code, planCode, dto);
  }

  @Get('organizations/:id/modules')
  @RequirePermission('manage_plans')
  organizationAccess(@Param('id') id: string) {
    return this.modules.organizationAccess(id);
  }

  @Put('organizations/:id/modules/:code')
  @HttpCode(200)
  @RequirePermission('manage_plans')
  setException(
    @Param('id') id: string,
    @Param('code') code: string,
    @Body() dto: OrganizationModuleDto,
  ) {
    return this.modules.setException(id, code, dto);
  }

  @Delete('organizations/:id/modules/:code')
  @HttpCode(200)
  @RequirePermission('manage_plans')
  removeException(@Param('id') id: string, @Param('code') code: string) {
    return this.modules.removeException(id, code);
  }
}
