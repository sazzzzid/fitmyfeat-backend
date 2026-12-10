import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { GymWebsite, PlatformWebsite, WebsiteTemplate } from '@prisma/client';
import { isUniqueViolation } from '../../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { isInEffect, pickCurrent } from '../../../platform/subscriptions/subscription-lifecycle/public.js';
import { ORGANIZATION_ARCHIVED, ORGANIZATION_NOT_FOUND } from '../../../platform/organizations/public.js';
import { DnsLookup } from './dns-lookup.js';
import {
  CUSTOM_DOMAIN_FLAG,
  CUSTOM_DOMAIN_NOT_INCLUDED,
  DOMAIN_MAPPING_NOT_FOUND,
  DOMAIN_NOT_VERIFIED,
  DOMAIN_OWNERSHIP_REQUIRED,
  DOMAIN_USED,
  SAAS_DOMAIN_REQUIRED,
  SUBDOMAIN_ACTIVE,
  SUBDOMAIN_REQUIRED,
  SUBDOMAIN_USED,
  TEMPLATE_CODE_USED,
  TEMPLATE_IN_USE,
  TEMPLATE_NOT_FOUND,
  TEMPLATE_UNAVAILABLE,
  dnsGuidance,
  hostnameFor,
  parseCustomDomain,
  parseSettings,
  parseSubdomain,
  parseTemplateCode,
  parseTemplateName,
  parseTemplateUpdate,
  parseWebsiteUpdate,
  sslFor,
  txtHasToken,
  type WebsiteSettings,
} from './website-rules.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORM_ID = 'platform';
const TEMPLATES = [
  { code: 'classic', name: 'Classic' },
  { code: 'studio', name: 'Studio' },
  { code: 'compact', name: 'Compact' },
] as const;

@Injectable()
export class WebsitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dns: DnsLookup,
  ) {}

  async getSettings(): Promise<WebsiteSettings> {
    return settingsOf(await this.platform());
  }

  async updateSettings(body: object): Promise<WebsiteSettings> {
    const values = parseSettings(body);
    const saved = await this.prisma.platformWebsite.upsert({
      where: { id: PLATFORM_ID },
      create: { id: PLATFORM_ID, ...values },
      update: values,
    });
    return settingsOf(saved);
  }

  async listTemplates() {
    const templates = await this.prisma.websiteTemplate.findMany({ orderBy: { code: 'asc' } });
    return { templates: templates.map(templateBody) };
  }

  async createTemplate(body: object) {
    const record = body as { code?: unknown; name?: unknown };
    const code = parseTemplateCode(record.code);
    const name = parseTemplateName(record.name);
    try {
      const template = await this.prisma.websiteTemplate.create({ data: { code, name } });
      return templateBody(template);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(TEMPLATE_CODE_USED);
      }
      throw error;
    }
  }

  async updateTemplate(code: string, body: object) {
    const data = parseTemplateUpdate(body);
    const updated = await this.prisma.websiteTemplate.updateMany({ where: { code }, data });
    if (updated.count === 0) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    const template = await this.prisma.websiteTemplate.findUniqueOrThrow({ where: { code } });
    return templateBody(template);
  }

  async removeTemplate(code: string) {
    const template = await this.prisma.websiteTemplate.findUnique({
      where: { code },
      include: { _count: { select: { websites: true } } },
    });
    if (!template) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    if (template._count.websites > 0) {
      throw new ConflictException(TEMPLATE_IN_USE);
    }
    await this.prisma.websiteTemplate.delete({ where: { code } });
    return { deleted: true };
  }

  async getForOrganization(gymId: string) {
    await this.requireGym(gymId);
    const [settings, website] = await Promise.all([
      this.platform(),
      this.ensureWebsite(gymId),
    ]);
    return this.present(settings, website);
  }

  async setSubdomain(gymId: string, body: object) {
    const subdomain = parseSubdomain(body);
    const gym = await this.requireWritableGym(gymId);
    const website = await this.ensureWebsite(gym.id);
    if (website.subdomainActive && website.subdomain !== subdomain) {
      throw new ConflictException(SUBDOMAIN_ACTIVE);
    }
    try {
      const saved = await this.prisma.gymWebsite.update({
        where: { gymId: gym.id },
        data: { subdomain },
      });
      return this.present(await this.platform(), saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(SUBDOMAIN_USED);
      }
      throw error;
    }
  }

  async activateSubdomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    const settings = await this.platform();
    if (settings.apexDomain === null) {
      throw new ConflictException(SAAS_DOMAIN_REQUIRED);
    }
    if (website.subdomain === null) {
      throw new ConflictException(SUBDOMAIN_REQUIRED);
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId },
      data: { subdomainActive: true },
    });
    return this.present(settings, saved);
  }

  async deactivateSubdomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: { subdomainActive: false },
    });
    return this.present(await this.platform(), saved);
  }

  async mapCustomDomain(gymId: string, body: object) {
    const gym = await this.requireWritableGym(gymId);
    await this.requireCustomDomainEligibility(gym.id);
    const settings = await this.platform();
    const website = await this.ensureWebsite(gym.id);
    const domain = parseCustomDomain(body, settings.apexDomain, website.subdomain);
    const same = website.customDomain === domain;
    try {
      const saved = await this.prisma.gymWebsite.update({
        where: { gymId: gym.id },
        data: same
          ? { customDomain: domain }
          : {
              customDomain: domain,
              verificationToken: newToken(),
              customVerifiedAt: null,
              customActive: false,
            },
      });
      return this.present(settings, saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(DOMAIN_USED);
      }
      throw error;
    }
  }

  async verifyCustomDomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    if (website.customDomain === null) {
      throw new NotFoundException(DOMAIN_MAPPING_NOT_FOUND);
    }
    let records: string[] = [];
    try {
      records = await this.dns.resolveTxt(`_fitmyfeat.${website.customDomain}`);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new ConflictException(DOMAIN_NOT_VERIFIED);
    }
    if (!txtHasToken(records, website.verificationToken)) {
      throw new ConflictException(DOMAIN_NOT_VERIFIED);
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: { customVerifiedAt: new Date() },
    });
    return this.present(await this.platform(), saved);
  }

  async activateCustomDomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    if (website.customDomain === null) {
      throw new NotFoundException(DOMAIN_MAPPING_NOT_FOUND);
    }
    if (website.customVerifiedAt === null) {
      throw new ConflictException(DOMAIN_OWNERSHIP_REQUIRED);
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: { customActive: true },
    });
    return this.present(await this.platform(), saved);
  }

  async deactivateCustomDomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    if (website.customDomain === null) {
      throw new NotFoundException(DOMAIN_MAPPING_NOT_FOUND);
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: { customActive: false },
    });
    return this.present(await this.platform(), saved);
  }

  async removeCustomDomain(gymId: string) {
    const website = await this.editableWebsite(gymId);
    if (website.customDomain === null) {
      throw new NotFoundException(DOMAIN_MAPPING_NOT_FOUND);
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: {
        customDomain: null,
        customVerifiedAt: null,
        customActive: false,
        verificationToken: newToken(),
      },
    });
    return this.present(await this.platform(), saved);
  }

  async updateOrganizationWebsite(gymId: string, body: object) {
    const values = parseWebsiteUpdate(body);
    const website = await this.editableWebsite(gymId);
    if (values.templateCode) {
      const template = await this.prisma.websiteTemplate.findUnique({
        where: { code: values.templateCode },
      });
      if (!template) {
        throw new NotFoundException(TEMPLATE_NOT_FOUND);
      }
      if (!template.isActive) {
        throw new ConflictException(TEMPLATE_UNAVAILABLE);
      }
    }
    const saved = await this.prisma.gymWebsite.update({
      where: { gymId: website.gymId },
      data: values,
    });
    return this.present(await this.platform(), saved);
  }

  async seedDefaults(): Promise<void> {
    await this.prisma.platformWebsite.upsert({
      where: { id: PLATFORM_ID },
      create: { id: PLATFORM_ID, siteName: 'FitMyFeat' },
      update: {},
    });
    await this.prisma.websiteTemplate.createMany({
      data: TEMPLATES.map((template) => ({ ...template, isActive: true })),
      skipDuplicates: true,
    });
  }

  private async present(settings: PlatformWebsite, website: GymWebsite) {
    const hostname = hostnameFor(website.subdomain, settings.apexDomain);
    return {
      gymId: website.gymId,
      apexDomain: settings.apexDomain,
      hostname,
      subdomain: website.subdomain,
      subdomainActive: website.subdomainActive,
      customDomain: website.customDomain,
      customVerifiedAt: website.customVerifiedAt?.toISOString() ?? null,
      customActive: website.customActive,
      published: website.published,
      templateCode: website.templateCode,
      ssl: sslFor({
        apexDomain: settings.apexDomain,
        subdomainActive: website.subdomainActive,
        customDomain: website.customDomain,
        customVerified: website.customVerifiedAt !== null,
        customActive: website.customActive,
      }),
      dns: dnsGuidance({
        apexDomain: settings.apexDomain,
        subdomain: website.subdomain,
        customDomain: website.customDomain,
        verificationToken: website.verificationToken,
      }),
    };
  }

  private async platform(): Promise<PlatformWebsite> {
    return this.prisma.platformWebsite.upsert({
      where: { id: PLATFORM_ID },
      create: { id: PLATFORM_ID, siteName: 'FitMyFeat' },
      update: {},
    });
  }

  private async ensureWebsite(gymId: string): Promise<GymWebsite> {
    const existing = await this.prisma.gymWebsite.findUnique({ where: { gymId } });
    if (existing) {
      return existing;
    }
    return this.prisma.gymWebsite.create({
      data: { gymId, verificationToken: newToken() },
    });
  }

  private async editableWebsite(gymId: string): Promise<GymWebsite> {
    const gym = await this.requireWritableGym(gymId);
    return this.ensureWebsite(gym.id);
  }

  private async requireCustomDomainEligibility(gymId: string): Promise<void> {
    const now = new Date();
    const rows = await this.prisma.subscription.findMany({ where: { gymId } });
    const current = pickCurrent(rows.filter((row) => isInEffect(row, now)));
    if (current === null || !current.featureFlags.includes(CUSTOM_DOMAIN_FLAG)) {
      throw new ConflictException(CUSTOM_DOMAIN_NOT_INCLUDED);
    }
  }

  private async requireGym(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const gym = await this.prisma.gym.findUnique({ where: { id } });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    return gym;
  }

  private async requireWritableGym(id: string) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    return gym;
  }
}

function settingsOf(row: PlatformWebsite): WebsiteSettings {
  return {
    apexDomain: row.apexDomain,
    siteName: row.siteName,
    supportEmail: row.supportEmail,
  };
}

function templateBody(template: WebsiteTemplate) {
  return { code: template.code, name: template.name, isActive: template.isActive };
}

function newToken(): string {
  return `ffv_${randomBytes(16).toString('hex')}`;
}
