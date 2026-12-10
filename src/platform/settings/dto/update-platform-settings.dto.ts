import { Allow, IsOptional } from 'class-validator';

export class UpdatePlatformSettingsDto {
  @IsOptional()
  @Allow()
  platformName?: unknown;

  @IsOptional()
  @Allow()
  supportEmail?: unknown;

  @IsOptional()
  @Allow()
  webUrl?: unknown;

  @IsOptional()
  @Allow()
  appUrl?: unknown;

  @IsOptional()
  @Allow()
  environmentLabel?: unknown;

  @IsOptional()
  @Allow()
  allowRegistration?: unknown;

  @IsOptional()
  @Allow()
  sessionMinutes?: unknown;

  @IsOptional()
  @Allow()
  otpEnabled?: unknown;

  @IsOptional()
  @Allow()
  otpLength?: unknown;

  @IsOptional()
  @Allow()
  otpTtlMinutes?: unknown;

  @IsOptional()
  @Allow()
  emailEnabled?: unknown;

  @IsOptional()
  @Allow()
  emailProvider?: unknown;

  @IsOptional()
  @Allow()
  emailFrom?: unknown;

  @IsOptional()
  @Allow()
  smsEnabled?: unknown;

  @IsOptional()
  @Allow()
  smsProvider?: unknown;

  @IsOptional()
  @Allow()
  smsSenderId?: unknown;

  @IsOptional()
  @Allow()
  notifyByEmail?: unknown;

  @IsOptional()
  @Allow()
  notifyBySms?: unknown;

  @IsOptional()
  @Allow()
  maxUploadBytes?: unknown;

  @IsOptional()
  @Allow()
  apiVersion?: unknown;

  @IsOptional()
  @Allow()
  rateLimitPerMinute?: unknown;

  @IsOptional()
  @Allow()
  maintenance?: unknown;

  @IsOptional()
  @Allow()
  maintenanceMessage?: unknown;

  @IsOptional()
  @Allow()
  locale?: unknown;

  @IsOptional()
  @Allow()
  timeZone?: unknown;

  @IsOptional()
  @Allow()
  brandName?: unknown;

  @IsOptional()
  @Allow()
  primaryColor?: unknown;
}
