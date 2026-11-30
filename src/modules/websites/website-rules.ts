import { BadRequestException } from '@nestjs/common';
import { isValidEmailAddress } from '../../common/validation/email-address.js';

export const WEBSITE_VALUES_INVALID = 'Website values are not valid';
export const ORGANIZATION_NOT_FOUND = 'Organization was not found';
export const ORGANIZATION_ARCHIVED = 'Organization is archived';
export const SAAS_DOMAIN_REQUIRED = 'SaaS domain is not configured';
export const SUBDOMAIN_REQUIRED = 'Subdomain is not configured';
export const SUBDOMAIN_ACTIVE = 'Subdomain is active';
export const SUBDOMAIN_USED = 'Subdomain is already used';
export const DOMAIN_USED = 'Domain is already used';
export const CUSTOM_DOMAIN_NOT_INCLUDED = 'Custom domain is not included in the current plan';
export const DOMAIN_NOT_VERIFIED = 'Domain ownership was not verified';
export const DOMAIN_OWNERSHIP_REQUIRED = 'Domain ownership is not verified';
export const DOMAIN_MAPPING_NOT_FOUND = 'Domain mapping was not found';
export const TEMPLATE_CODE_USED = 'Template code is already used';
export const TEMPLATE_NOT_FOUND = 'Template was not found';
export const TEMPLATE_UNAVAILABLE = 'Template is not available';
export const TEMPLATE_IN_USE = 'Template is in use';
export const CUSTOM_DOMAIN_FLAG = 'custom_domain';

const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'admin', 'app', 'mail', 'static', 'cdn']);
const TEMPLATE_CODE = /^[a-z][a-z0-9_]{0,31}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export interface WebsiteSettingsInput {
  apexDomain?: string | null;
  siteName?: string;
  supportEmail?: string | null;
}

export interface WebsiteSettings {
  apexDomain: string | null;
  siteName: string;
  supportEmail: string | null;
}

export interface SslStatus {
  subdomain: 'unavailable' | 'active';
  custom: 'none' | 'pending' | 'active';
}

export interface DnsGuidance {
  subdomain: { type: 'CNAME'; host: string; value: string } | null;
  custom: {
    cname: { type: 'CNAME'; host: string; value: string };
    txt: { type: 'TXT'; host: string; value: string };
  } | null;
}

export function parseSettings(body: object): WebsiteSettingsInput {
  const record = body as Record<string, unknown>;
  const values: WebsiteSettingsInput = {};
  if (record.apexDomain !== undefined) {
    values.apexDomain = record.apexDomain === null ? null : parseHostname(record.apexDomain);
  }
  if (record.siteName !== undefined) {
    if (!isSiteName(record.siteName)) {
      throw invalid();
    }
    values.siteName = record.siteName;
  }
  if (record.supportEmail !== undefined) {
    if (record.supportEmail === null) {
      values.supportEmail = null;
    } else if (typeof record.supportEmail !== 'string' || !isValidEmailAddress(record.supportEmail)) {
      throw invalid();
    } else {
      values.supportEmail = record.supportEmail;
    }
  }
  if (
    values.apexDomain === undefined &&
    values.siteName === undefined &&
    values.supportEmail === undefined
  ) {
    throw invalid();
  }
  return values;
}

export function parseSubdomain(body: object): string | null {
  const value = (body as { subdomain?: unknown }).subdomain;
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !LABEL.test(value) || RESERVED_SUBDOMAINS.has(value)) {
    throw invalid();
  }
  return value;
}

export function parseCustomDomain(body: object, apexDomain: string | null, subdomain: string | null): string {
  const domain = parseHostname((body as { domain?: unknown }).domain);
  if (apexDomain !== null && (domain === apexDomain || domain.endsWith(`.${apexDomain}`))) {
    throw invalid();
  }
  if (subdomain !== null && apexDomain !== null && domain === `${subdomain}.${apexDomain}`) {
    throw invalid();
  }
  return domain;
}

export function parseTemplateCode(value: unknown): string {
  if (typeof value !== 'string' || !TEMPLATE_CODE.test(value)) {
    throw invalid();
  }
  return value;
}

export function parseTemplateName(value: unknown): string {
  if (!isSiteName(value)) {
    throw invalid();
  }
  return value;
}

export function parseTemplateUpdate(body: object): { name?: string; isActive?: boolean } {
  const record = body as Record<string, unknown>;
  const values: { name?: string; isActive?: boolean } = {};
  if (record.name !== undefined) {
    values.name = parseTemplateName(record.name);
  }
  if (record.isActive !== undefined) {
    if (typeof record.isActive !== 'boolean') {
      throw invalid();
    }
    values.isActive = record.isActive;
  }
  if (values.name === undefined && values.isActive === undefined) {
    throw invalid();
  }
  return values;
}

export function parseWebsiteUpdate(body: object): {
  published?: boolean;
  templateCode?: string | null;
} {
  const record = body as Record<string, unknown>;
  const values: { published?: boolean; templateCode?: string | null } = {};
  if (record.published !== undefined) {
    if (typeof record.published !== 'boolean') {
      throw invalid();
    }
    values.published = record.published;
  }
  if (record.templateCode !== undefined) {
    values.templateCode = record.templateCode === null ? null : parseTemplateCode(record.templateCode);
  }
  if (values.published === undefined && values.templateCode === undefined) {
    throw invalid();
  }
  return values;
}

export function hostnameFor(subdomain: string | null, apexDomain: string | null): string | null {
  if (subdomain === null || apexDomain === null) {
    return null;
  }
  return `${subdomain}.${apexDomain}`;
}

export function sslFor(input: {
  apexDomain: string | null;
  subdomainActive: boolean;
  customDomain: string | null;
  customVerified: boolean;
  customActive: boolean;
}): SslStatus {
  return {
    subdomain:
      input.subdomainActive && input.apexDomain !== null ? 'active' : 'unavailable',
    custom:
      input.customDomain === null
        ? 'none'
        : input.customVerified && input.customActive
          ? 'active'
          : 'pending',
  };
}

export function dnsGuidance(input: {
  apexDomain: string | null;
  subdomain: string | null;
  customDomain: string | null;
  verificationToken: string;
}): DnsGuidance {
  const target = hostnameFor(input.subdomain, input.apexDomain) ?? input.apexDomain;
  return {
    subdomain:
      input.subdomain !== null && input.apexDomain !== null
        ? { type: 'CNAME', host: input.subdomain, value: input.apexDomain }
        : null,
    custom:
      input.customDomain !== null && target !== null
        ? {
            cname: { type: 'CNAME', host: input.customDomain, value: target },
            txt: {
              type: 'TXT',
              host: `_fitmyfeat.${input.customDomain}`,
              value: input.verificationToken,
            },
          }
        : null,
  };
}

export function txtHasToken(records: readonly string[], token: string): boolean {
  return records.includes(token);
}

function parseHostname(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalid();
  }
  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  const labels = domain.split('.');
  if (labels.length < 2 || domain.length > 253 || labels.some((label) => !LABEL.test(label))) {
    throw invalid();
  }
  return domain;
}

function isSiteName(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 80 && /[^\s]/.test(value);
}

function invalid(): BadRequestException {
  return new BadRequestException(WEBSITE_VALUES_INVALID);
}
