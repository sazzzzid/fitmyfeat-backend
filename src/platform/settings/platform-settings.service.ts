import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PlatformSetting } from '@prisma/client';
import { ACCESS_TOKEN_MAX_AGE_SECONDS } from '../../config/access-token.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import {
  SETTINGS_ID,
  defaultSettings,
  parseSettingsUpdate,
  type PlatformSettingsValues,
} from './platform-settings-rules.js';

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async get() {
    const row = await this.read();
    return this.present(row ?? defaultSettings());
  }

  async update(body: object) {
    const values = parseSettingsUpdate(body);
    const row = await this.prisma.platformSetting.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...defaultSettings(), ...values },
      update: values,
    });
    return this.present(valuesOf(row));
  }

  async read(): Promise<PlatformSettingsValues | null> {
    try {
      const row = await this.prisma.platformSetting.findUnique({ where: { id: SETTINGS_ID } });
      return row ? valuesOf(row) : null;
    } catch {
      return null;
    }
  }

  private present(values: PlatformSettingsValues) {
    return {
      ...values,
      runtimeEnvironment: process.env.NODE_ENV || 'development',
      emailSecretConfigured: Boolean(this.config.get<string>('resendApiKey')),
      accessTokenMinutes: ACCESS_TOKEN_MAX_AGE_SECONDS / 60,
    };
  }
}

function valuesOf(row: PlatformSetting): PlatformSettingsValues {
  const defaults = defaultSettings();
  return {
    platformName: row.platformName,
    supportEmail: row.supportEmail,
    webUrl: row.webUrl,
    appUrl: row.appUrl,
    environmentLabel: row.environmentLabel === 'staging' ? 'staging' : defaults.environmentLabel,
    allowRegistration: row.allowRegistration,
    sessionMinutes: row.sessionMinutes,
    otpEnabled: row.otpEnabled,
    otpLength: row.otpLength,
    otpTtlMinutes: row.otpTtlMinutes,
    emailEnabled: row.emailEnabled,
    emailProvider: row.emailProvider === 'resend' ? 'resend' : 'none',
    emailFrom: row.emailFrom,
    smsEnabled: row.smsEnabled,
    smsProvider: row.smsProvider === 'msg91' ? 'msg91' : 'none',
    smsSenderId: row.smsSenderId,
    notifyByEmail: row.notifyByEmail,
    notifyBySms: row.notifyBySms,
    maxUploadBytes: row.maxUploadBytes,
    apiVersion: row.apiVersion,
    rateLimitPerMinute: row.rateLimitPerMinute,
    maintenance: row.maintenance,
    maintenanceMessage: row.maintenanceMessage,
    locale: row.locale === 'hi' ? 'hi' : 'en',
    timeZone: row.timeZone,
    brandName: row.brandName,
    primaryColor: row.primaryColor,
  };
}
