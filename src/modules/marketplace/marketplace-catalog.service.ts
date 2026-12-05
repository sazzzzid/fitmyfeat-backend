import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MarketplaceProduct } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { GYM_NOT_FOUND, parseId, parseReason } from './marketplace-rules.js';
import {
  IMAGE_LIMIT,
  MAX_PRODUCT_IMAGES,
  PRODUCT_CANNOT_PUBLISH,
  PRODUCT_NOT_SELLABLE,
} from './marketplace-catalog.js';
import { sellerImage, type SellerImageFile } from './marketplace-seller-files.js';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const IMAGE_DIRECTORY = join(process.cwd(), 'storage', 'marketplace-product-images');
const PRODUCT_NOT_FOUND = 'Marketplace product was not found';

@Injectable()
export class MarketplaceCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status?: string) {
    const rows = await this.prisma.marketplaceProduct.findMany({
      where: status ? { status: status as MarketplaceProduct['status'] } : undefined,
      include: { gym: { select: { gymName: true } }, category: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return {
      products: rows.map((row) => ({
        id: row.id,
        gymId: row.gymId,
        gymName: row.gym.gymName,
        categoryName: row.category.name,
        name: row.name,
        sku: row.sku,
        status: row.status,
        sellingPricePaise: row.sellingPricePaise,
        quantity: row.quantity,
      })),
    };
  }

  async approve(actorId: string, productId: string, body: object) {
    return this.setModeration(actorId, productId, body, 'product_approved', async (product) => {
      if (product.status !== 'pending_review') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      return { status: 'approved' as const, approvedAt: new Date(), rejectionReason: null };
    });
  }

  async reject(actorId: string, productId: string, body: object) {
    const reason = parseReason(body);
    return this.setModeration(actorId, productId, body, 'product_rejected', async (product) => {
      if (product.status !== 'pending_review') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      return { status: 'draft' as const, rejectionReason: reason, approvedAt: null };
    }, reason);
  }

  async suspend(actorId: string, productId: string, body: object) {
    return this.setModeration(actorId, productId, body, 'product_suspended', async (product) => {
      if (product.status === 'archived') {
        throw new ConflictException(PRODUCT_NOT_SELLABLE);
      }
      return { status: 'suspended' as const };
    });
  }

  async reinstate(actorId: string, productId: string, body: object) {
    return this.setModeration(actorId, productId, body, 'product_reinstated', async (product) => {
      if (product.status !== 'suspended') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      return { status: 'approved' as const, approvedAt: new Date() };
    });
  }

  async policies() {
    const rows = await this.prisma.marketplaceContentPolicy.findMany({ orderBy: { phrase: 'asc' } });
    return { policies: rows.map(toPolicy) };
  }

  async createPolicy(actorId: string, body: object) {
    const values = parsePolicy(body);
    const reason = parseReason(body);
    const policy = await this.prisma.marketplaceContentPolicy.create({ data: values });
    await this.prisma.marketplaceChange.create({
      data: { actorUserId: actorId, gymId: null, action: 'product_policy_created', reason },
    });
    return toPolicy(policy);
  }

  async updatePolicy(actorId: string, policyId: string, body: object) {
    const id = parseId(policyId);
    const reason = parseReason(body);
    const record = asRecord(body);
    if (typeof record.isActive !== 'boolean') {
      throw new BadRequestException('Marketplace values are not valid');
    }
    const policy = await this.prisma.marketplaceContentPolicy.update({
      where: { id },
      data: { isActive: record.isActive },
    });
    await this.prisma.marketplaceChange.create({
      data: { actorUserId: actorId, gymId: null, action: 'product_policy_updated', reason },
    });
    return toPolicy(policy);
  }

  async reports() {
    const rows = await this.prisma.marketplaceProductReport.findMany({
      include: { product: { select: { name: true, gymId: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      reports: rows.map((row) => ({
        id: row.id,
        productId: row.productId,
        gymId: row.gymId,
        productName: row.product.name,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async report(actorId: string, productId: string, body: object) {
    const reason = parseReason(body);
    const product = await this.requireProduct(productId);
    const row = await this.prisma.marketplaceProductReport.create({
      data: { productId: product.id, gymId: product.gymId, reason, actorUserId: actorId },
    });
    return { id: row.id, productId: row.productId, reason: row.reason, createdAt: row.createdAt.toISOString() };
  }

  async requestDocument(actorId: string, productId: string, body: object) {
    const reason = parseReason(body);
    const product = await this.requireProduct(productId);
    const row = await this.prisma.marketplaceProductDocumentRequest.create({
      data: { productId: product.id, gymId: product.gymId, message: reason },
    });
    await this.prisma.marketplaceChange.create({
      data: { actorUserId: actorId, gymId: product.gymId, action: 'product_documents_requested', reason },
    });
    return { id: row.id, productId: row.productId, message: row.message, status: row.status };
  }

  async addImage(ownerId: string, productId: string, file: SellerImageFile | undefined) {
    const image = sellerImage(file);
    if (!image || !file) {
      throw new BadRequestException('Product images exceed the upload limit');
    }
    const gym = await this.owned(ownerId);
    const product = await this.ownedProduct(gym.id, productId);
    const count = await this.prisma.marketplaceProductImage.count({ where: { productId: product.id } });
    if (count >= MAX_PRODUCT_IMAGES) {
      throw new ConflictException(IMAGE_LIMIT);
    }
    await mkdir(IMAGE_DIRECTORY, { recursive: true });
    const storedName = `${randomUUID()}${image.extension}`;
    await writeFile(join(IMAGE_DIRECTORY, storedName), file.buffer);
    const row = await this.prisma.marketplaceProductImage.create({
      data: {
        productId: product.id,
        gymId: gym.id,
        storedName,
        contentType: image.contentType,
        sizeBytes: file.size,
        sortOrder: count,
      },
    });
    return { id: row.id, contentType: row.contentType, sizeBytes: row.sizeBytes, sortOrder: row.sortOrder };
  }

  async removeImage(ownerId: string, productId: string, imageId: string) {
    const gym = await this.owned(ownerId);
    const product = await this.ownedProduct(gym.id, productId);
    const image = await this.prisma.marketplaceProductImage.findUnique({ where: { id: parseId(imageId) } });
    if (!image || image.productId !== product.id) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    const open = await this.prisma.marketplaceReservation.findMany({
      where: { productId: product.id, status: { in: ['reserved', 'paid'] } },
    });
    if (open.some((reservation) => reservation.imageStoredNames.includes(image.storedName))) {
      throw new ConflictException('Product image is used by an active reservation');
    }
    await this.prisma.marketplaceProductImage.delete({ where: { id: image.id } });
    await rm(join(IMAGE_DIRECTORY, image.storedName), { force: true });
    return { id: image.id, removed: true };
  }

  private async setModeration(
    actorId: string,
    productId: string,
    body: object,
    action: string,
    change: (product: MarketplaceProduct) => Promise<Record<string, unknown>>,
    reason = parseReason(body),
  ) {
    const product = await this.requireProduct(productId);
    const data = await change(product);
    const updated = await this.prisma.marketplaceProduct.update({ where: { id: product.id }, data });
    await this.prisma.marketplaceChange.create({
      data: { actorUserId: actorId, gymId: product.gymId, action, reason },
    });
    return { id: updated.id, status: updated.status, rejectionReason: updated.rejectionReason };
  }

  private async requireProduct(productId: string): Promise<MarketplaceProduct> {
    const product = await this.prisma.marketplaceProduct.findUnique({ where: { id: parseId(productId) } });
    if (!product) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    return product;
  }

  private async owned(ownerId: string) {
    const gym = await this.prisma.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async ownedProduct(gymId: string, productId: string) {
    const product = await this.requireProduct(productId);
    if (product.gymId !== gymId) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    return product;
  }
}

function toPolicy(row: { id: string; kind: string; phrase: string; isActive: boolean }) {
  return { id: row.id, kind: row.kind, phrase: row.phrase, isActive: row.isActive };
}

function parsePolicy(body: object): { kind: string; phrase: string } {
  const record = asRecord(body);
  if ((record.kind !== 'prohibited_word' && record.kind !== 'claim') || typeof record.phrase !== 'string') {
    throw new BadRequestException('Marketplace values are not valid');
  }
  const phrase = record.phrase.trim();
  if (phrase.length < 2 || phrase.length > 80) {
    throw new BadRequestException('Marketplace values are not valid');
  }
  return { kind: record.kind, phrase };
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('Marketplace values are not valid');
  }
  return body as Record<string, unknown>;
}
