import { Allow, IsArray, IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';
import { GROUP_VALUES_INVALID, ROLE_VALUES_INVALID } from '../role-access.js';

const message = ROLE_VALUES_INVALID;

export class CreatePlatformRoleDto {
  @IsString({ message })
  name?: string;

  @IsOptional()
  @IsString({ message })
  description?: string;

  @IsInt({ message })
  rank?: number;

  @IsOptional()
  @Allow()
  parentRole?: unknown;

  @IsBoolean({ message })
  platformAccess?: boolean;

  @IsBoolean({ message })
  supportAccess?: boolean;

  @IsBoolean({ message })
  privileged?: boolean;
}

export class UpdatePlatformRoleDto {
  @IsOptional()
  @IsString({ message })
  description?: string;

  @IsOptional()
  @IsInt({ message })
  rank?: number;

  @IsOptional()
  @Allow()
  parentRole?: unknown;

  @IsOptional()
  @IsBoolean({ message })
  platformAccess?: boolean;

  @IsOptional()
  @IsBoolean({ message })
  supportAccess?: boolean;

  @IsOptional()
  @IsBoolean({ message })
  privileged?: boolean;
}

export class SetRolePermissionDto {
  @IsString({ message })
  permission?: string;

  @IsString({ message })
  state?: string;
}

export class UpdatePermissionGroupDto {
  @IsArray({ message: GROUP_VALUES_INVALID })
  @IsString({ each: true, message: GROUP_VALUES_INVALID })
  permissions?: string[];
}
