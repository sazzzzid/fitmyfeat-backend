import { Allow, IsBoolean, IsOptional, IsString } from 'class-validator';
import { MODULE_VALUES_INVALID } from '../module-rules.js';

const message = MODULE_VALUES_INVALID;

export class UpdateModuleDto {
  @IsOptional()
  @IsBoolean({ message })
  isActive?: boolean;

  @IsOptional()
  @IsString({ message })
  rollout?: string;
}

export class PlanModuleDto {
  @IsBoolean({ message })
  enabled?: boolean;

  @IsOptional()
  @Allow()
  usageLimit?: unknown;
}

export class OrganizationModuleDto {
  @IsString({ message })
  effect?: string;

  @IsOptional()
  @Allow()
  usageLimit?: unknown;
}
