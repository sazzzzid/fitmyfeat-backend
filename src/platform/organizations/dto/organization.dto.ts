import { Allow, IsOptional, IsString, MinLength } from 'class-validator';
import { PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import { ORGANIZATION_VALUES_INVALID } from '../organization-rules.js';

const required = {
  message: ORGANIZATION_VALUES_INVALID,
} as const;

export class CreateOrganizationDto {
  @IsString(required)
  @MinLength(1, required)
  ownerEmail!: string;

  @IsString(required)
  @MinLength(1, required)
  gymName!: string;

  @IsString(required)
  @MinLength(1, required)
  address!: string;

  @IsString(required)
  @MinLength(1, required)
  contact!: string;

  @IsString(required)
  @MinLength(1, required)
  timing!: string;

  @Allow()
  contactEmail?: unknown;

  @Allow()
  description?: unknown;

  @Allow()
  mapsUrl?: unknown;
}

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString(required)
  gymName?: string;

  @IsOptional()
  @IsString(required)
  address?: string;

  @IsOptional()
  @IsString(required)
  contact?: string;

  @IsOptional()
  @IsString(required)
  timing?: string;

  @Allow()
  contactEmail?: unknown;

  @Allow()
  description?: unknown;

  @Allow()
  mapsUrl?: unknown;
}

export class AssignOwnerDto {
  @IsString(required)
  @MinLength(1, required)
  ownerEmail!: string;
}

export class ListOrganizationsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  verified?: string;
}
