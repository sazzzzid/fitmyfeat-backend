import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { LeadsService } from '../../leads/leads.service.js';
import { StaffService } from '../../staff/staff.service.js';
import { WebsitesService } from '../domain-management/websites.service.js';
import { galleryImage, galleryPath, removeGalleryImage, writeGalleryImage, type GalleryFile } from './gallery-image.js';
import { paiseToRupees } from '../../members/member-values.js';
import {
  GALLERY_LIMIT,
  GALLERY_NOT_FOUND,
  GYM_NOT_ACTIVE,
  IMAGE_INVALID,
  TESTIMONIAL_LIMIT,
  TESTIMONIAL_NOT_FOUND,
  parseContent,
  parseTestimonial,
} from './gym-website-rules.js';

const PAGE_NOT_FOUND = 'Website was not found';
const STAFF_NOT_FOUND = 'Staff member was not found';
const NOT_TRAINER = 'Staff is not a trainer';
const PRODUCT_NOT_FOUND = 'Membership product was not found';
const PRODUCT_INACTIVE = 'Membership product is not active';

const EMPTY_CONTENT = {
  headline: null, intro: null, about: null, phone: null, email: null, address: null, mapsUrl: null,
  seoTitle: null, seoDescription: null, enquiriesEnabled: true, trialsEnabled: true, showPlans: false,
  facilities: [] as string[], trainerIds: [] as string[], productIds: [] as string[],
};

@Injectable()
export class GymWebsiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly websites: WebsitesService,
    private readonly leads: LeadsService,
  ) {}

  async editor(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const [domain, gym, content, gallery, testimonials] = await Promise.all([
      this.websites.getForOrganization(gymId),
      this.prisma.gym.findUniqueOrThrow({ where: { id: gymId }, include: { configuration: true } }),
      this.prisma.gymWebsiteContent.findUnique({ where: { gymId } }),
      this.prisma.websiteGalleryImage.findMany({ where: { gymId }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.websiteTestimonial.findMany({ where: { gymId }, orderBy: { sortOrder: 'asc' } }),
    ]);
    return {
      domain,
      branding: branding(gym),
      content: content ? presentContent(content) : EMPTY_CONTENT,
      gallery: gallery.map(presentImage),
      testimonials: testimonials.map(presentQuote),
    };
  }

  async saveContent(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseContent(body);
    if (values.trainerIds) await this.requireTrainers(gymId, values.trainerIds as string[]);
    if (values.productIds) await this.requireProducts(gymId, values.productIds as string[]);
    const saved = await this.prisma.gymWebsiteContent.upsert({
      where: { gymId },
      create: { gymId, ...values },
      update: values,
    });
    return presentContent(saved);
  }

  async templates(callerId: string) {
    await this.activeGym(callerId);
    const listed = await this.websites.listTemplates();
    return { templates: listed.templates.filter((template) => template.isActive) };
  }

  chooseTemplate(callerId: string, body: object) {
    return this.withGym(callerId, (gymId) => this.websites.updateOrganizationWebsite(gymId, body));
  }

  publish(callerId: string, published: boolean) {
    return this.withGym(callerId, (gymId) => this.websites.updateOrganizationWebsite(gymId, { published }));
  }

  mapDomain(callerId: string, body: object) {
    return this.withGym(callerId, (gymId) => this.websites.mapCustomDomain(gymId, body));
  }

  verifyDomain(callerId: string) {
    return this.withGym(callerId, (gymId) => this.websites.verifyCustomDomain(gymId));
  }

  activateDomain(callerId: string) {
    return this.withGym(callerId, (gymId) => this.websites.activateCustomDomain(gymId));
  }

  deactivateDomain(callerId: string) {
    return this.withGym(callerId, (gymId) => this.websites.deactivateCustomDomain(gymId));
  }

  removeDomain(callerId: string) {
    return this.withGym(callerId, (gymId) => this.websites.removeCustomDomain(gymId));
  }

  async addImage(callerId: string, file: GalleryFile | undefined) {
    const gymId = await this.activeGym(callerId);
    const parsed = galleryImage(file);
    if (!parsed) throw new BadRequestException(IMAGE_INVALID);
    const count = await this.prisma.websiteGalleryImage.count({ where: { gymId } });
    if (count >= 12) throw new ConflictException(GALLERY_LIMIT);
    const id = randomUUID();
    const storedName = await writeGalleryImage(id, parsed.extension, file!.buffer);
    const image = await this.prisma.websiteGalleryImage.create({
      data: { id, gymId, fileName: parsed.fileName, contentType: parsed.contentType, sizeBytes: file!.size, storedName, sortOrder: count },
    });
    return presentImage(image);
  }

  async removeImage(callerId: string, imageId: string) {
    const gymId = await this.activeGym(callerId);
    const image = await this.image(gymId, imageId);
    await this.prisma.websiteGalleryImage.delete({ where: { id: image.id } });
    await removeGalleryImage(image.storedName);
    return { deleted: true };
  }

  async addQuote(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseTestimonial(body);
    const count = await this.prisma.websiteTestimonial.count({ where: { gymId } });
    if (count >= 20) throw new ConflictException(TESTIMONIAL_LIMIT);
    const quote = await this.prisma.websiteTestimonial.create({ data: { gymId, ...values, sortOrder: count } });
    return presentQuote(quote);
  }

  async removeQuote(callerId: string, quoteId: string) {
    const gymId = await this.activeGym(callerId);
    if (!isUUID(quoteId)) throw new NotFoundException(TESTIMONIAL_NOT_FOUND);
    const removed = await this.prisma.websiteTestimonial.deleteMany({ where: { id: quoteId, gymId } });
    if (removed.count === 0) throw new NotFoundException(TESTIMONIAL_NOT_FOUND);
    return { deleted: true };
  }

  async openOwnedImage(callerId: string, imageId: string) {
    const gymId = await this.activeGym(callerId);
    return this.stream(await this.image(gymId, imageId));
  }

  async page(subdomain: string) {
    const gym = await this.publishedGym(subdomain);
    const [content, gallery, testimonials, trainers, plans] = await Promise.all([
      this.prisma.gymWebsiteContent.findUnique({ where: { gymId: gym.id } }),
      this.prisma.websiteGalleryImage.findMany({ where: { gymId: gym.id }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.websiteTestimonial.findMany({ where: { gymId: gym.id }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.staffMember.findMany({ where: { gymId: gym.id, title: 'trainer', disabledAt: null } }),
      this.prisma.membershipProduct.findMany({ where: { gymId: gym.id, isActive: true }, orderBy: { name: 'asc' } }),
    ]);
    const saved = content ?? EMPTY_CONTENT;
    const trainerIds = new Set(saved.trainerIds);
    const productIds = new Set(saved.productIds);
    return {
      ...branding(gym),
      templateCode: gym.website?.templateCode ?? null,
      headline: saved.headline,
      intro: saved.intro,
      about: saved.about,
      contact: {
        phone: saved.phone ?? gym.configuration?.phone ?? gym.contact,
        email: saved.email ?? gym.configuration?.publicEmail ?? gym.contactEmail,
        address: saved.address ?? gym.address,
        mapsUrl: saved.mapsUrl ?? gym.mapsUrl,
      },
      facilities: saved.facilities,
      gallery: gallery.map(presentImage),
      trainers: trainers.filter((person) => trainerIds.has(person.id)).map((person) => ({ id: person.id, fullName: person.fullName, bio: person.bio })),
      plans: saved.showPlans ? plans.filter((plan) => productIds.has(plan.id)).map((plan) => ({
        id: plan.id, name: plan.name, planInterval: plan.planInterval, durationDays: plan.durationDays, benefits: plan.benefits, price: paiseToRupees(plan.pricePaise),
      })) : [],
      testimonials: testimonials.map(presentQuote),
      seo: { title: saved.seoTitle, description: saved.seoDescription },
      enquiriesEnabled: saved.enquiriesEnabled,
      trialsEnabled: saved.trialsEnabled,
    };
  }

  async openPublicImage(subdomain: string, imageId: string) {
    const gym = await this.publishedGym(subdomain);
    return this.stream(await this.image(gym.id, imageId));
  }

  trial(body: object) {
    return this.leads.bookTrial(body);
  }

  private async publishedGym(subdomain: string) {
    if (typeof subdomain !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
      throw new NotFoundException(PAGE_NOT_FOUND);
    }
    const website = await this.prisma.gymWebsite.findUnique({
      where: { subdomain },
      include: { gym: { include: { configuration: true } } },
    });
    if (!website?.published || !website.subdomainActive || website.gym.status !== 'active') {
      throw new NotFoundException(PAGE_NOT_FOUND);
    }
    return { ...website.gym, website };
  }

  private async requireTrainers(gymId: string, trainerIds: string[]) {
    const staff = await this.prisma.staffMember.findMany({ where: { gymId, id: { in: trainerIds } } });
    if (staff.length !== trainerIds.length) throw new NotFoundException(STAFF_NOT_FOUND);
    if (staff.some((person) => person.disabledAt)) throw new ConflictException('Staff account is disabled');
    if (staff.some((person) => person.title !== 'trainer')) throw new ConflictException(NOT_TRAINER);
  }

  private async requireProducts(gymId: string, productIds: string[]) {
    const products = await this.prisma.membershipProduct.findMany({ where: { gymId, id: { in: productIds } } });
    if (products.length !== productIds.length) throw new NotFoundException(PRODUCT_NOT_FOUND);
    if (products.some((product) => !product.isActive)) throw new ConflictException(PRODUCT_INACTIVE);
  }

  private async image(gymId: string, imageId: string) {
    if (!isUUID(imageId)) throw new NotFoundException(GALLERY_NOT_FOUND);
    const image = await this.prisma.websiteGalleryImage.findFirst({ where: { id: imageId, gymId } });
    if (!image) throw new NotFoundException(GALLERY_NOT_FOUND);
    return image;
  }

  private stream(image: { storedName: string; contentType: string }) {
    return new StreamableFile(createReadStream(galleryPath(image.storedName)), { type: image.contentType });
  }

  private async withGym<T>(callerId: string, action: (gymId: string) => Promise<T>) {
    return action(await this.activeGym(callerId));
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function branding(gym: { gymName: string | null; logoValue: string | null; configuration: { primaryColor: string; accentColor: string } | null }) {
  return {
    gymName: gym.gymName,
    logoValue: gym.logoValue,
    primaryColor: gym.configuration?.primaryColor ?? '#111827',
    accentColor: gym.configuration?.accentColor ?? '#2563eb',
  };
}

function presentContent(row: {
  headline: string | null;
  intro: string | null;
  about: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  mapsUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  enquiriesEnabled: boolean;
  trialsEnabled: boolean;
  showPlans: boolean;
  facilities: string[];
  trainerIds: string[];
  productIds: string[];
}) {
  return {
    headline: row.headline, intro: row.intro, about: row.about, phone: row.phone, email: row.email,
    address: row.address, mapsUrl: row.mapsUrl, seoTitle: row.seoTitle, seoDescription: row.seoDescription,
    enquiriesEnabled: row.enquiriesEnabled, trialsEnabled: row.trialsEnabled, showPlans: row.showPlans,
    facilities: row.facilities, trainerIds: row.trainerIds, productIds: row.productIds,
  };
}

function presentImage(image: { id: string; fileName: string; contentType: string }) {
  return { id: image.id, fileName: image.fileName, contentType: image.contentType };
}

function presentQuote(quote: { id: string; name: string; quote: string }) {
  return { id: quote.id, name: quote.name, quote: quote.quote };
}
