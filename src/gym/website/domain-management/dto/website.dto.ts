import { Allow, IsBoolean, IsOptional, IsString } from 'class-validator';
import { WEBSITE_VALUES_INVALID } from '../website-rules.js';

const message = WEBSITE_VALUES_INVALID;

export class UpdateWebsiteSettingsDto {
  @IsOptional()
  @Allow()
  apexDomain?: unknown;

  @IsOptional()
  @IsString({ message })
  siteName?: string;

  @IsOptional()
  @Allow()
  supportEmail?: unknown;
}

export class CreateTemplateDto {
  @IsString({ message })
  code?: string;

  @IsString({ message })
  name?: string;
}

export class UpdateTemplateDto {
  @IsOptional()
  @IsString({ message })
  name?: string;

  @IsOptional()
  @IsBoolean({ message })
  isActive?: boolean;
}

export class SubdomainDto {
  @Allow()
  subdomain?: unknown;
}

export class CustomDomainDto {
  @IsString({ message })
  domain?: string;
}

export class UpdateGymWebsiteDto {
  @IsOptional()
  @IsBoolean({ message })
  published?: boolean;

  @IsOptional()
  @Allow()
  templateCode?: unknown;
}
