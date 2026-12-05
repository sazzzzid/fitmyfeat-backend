import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { MarketplaceActivityService } from './marketplace-activity.service.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  availableUnits,
  holdsStock,
  nextStockOnHand,
  parseIdempotencyKey,
  parseStockAction,
  adjustmentDelta,
  reservedUnits,
} from './marketplace-inventory.js';
import { GYM_NOT_FOUND, parseId, parseReason } from './marketplace-rules.js';

type Db = Prisma.TransactionClient;

@Injectable()
export class MarketplaceInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity?: MarketplaceActivityService,
  ) {}

  async summary(ownerId: string) {
    const gym = await this.owned(ownerId);
    const [products, reservations, branches] = await Promise.all([
      this.prisma.marketplaceProduct.findMany({ where: { gymId: gym.id }, orderBy: { name: 'asc' } }),
      this.prisma.marketplaceReservation.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceBranchStock.findMany({ where: { product: { gymId: gym.id } } }),
    ]);
    const now = new Date();
    const rows = products.map((product) => {
      const reservedQuantity = reservedUnits(
        reservations.filter((row) => row.productId === product.id && holdsStock(row, now)),
      );
      const available = availableUnits(product.quantity, reservedQuantity);
      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        status: product.status,
        availability: product.availability,
        stockOnHand: product.quantity,
        reservedQuantity,
        available,
        branches: branches
          .filter((row) => row.productId === product.id)
          .map((row) => ({
            branchId: row.branchId,
            stockOnHand: row.stockOnHand,
            availability: row.availability,
            reservedQuantity: reservedUnits(
              reservations.filter(
                (reservation) =>
                  reservation.productId === product.id &&
                  reservation.branchId === row.branchId &&
                  holdsStock(reservation, now),
              ),
            ),
          })),
      };
    });
    return {
      totalProducts: rows.length,
      availableProducts: rows.filter((row) => row.availability && row.available > 0 && row.status !== 'archived' && row.status !== 'suspended').length,
      outOfStockProducts: rows.filter((row) => !row.availability || row.available <= 0).length,
      products: rows,
    };
  }

  async movements(ownerId: string, productId?: string) {
    const gym = await this.owned(ownerId);
    const rows = await this.prisma.marketplaceStockMovement.findMany({
      where: { gymId: gym.id, ...(productId ? { productId: parseId(productId) } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { movements: rows.map(toMovement) };
  }

  async adjust(ownerId: string, body: object) {
    const action = parseStockAction(readField(body, 'action'));
    const delta = adjustmentDelta(action, body);
    const reason = parseReason(body);
    const idempotencyKey = parseIdempotencyKey(readField(body, 'idempotencyKey'));
    const productId = parseId(readField(body, 'productId'));
    const branchId = optionalId(readField(body, 'branchId'));
    try {
      return await this.prisma.$transaction(async (tx) => {
        const gym = await this.ownedIn(tx, ownerId);
        await lockProduct(tx, productId);
        const existing = await tx.marketplaceStockMovement.findUnique({
          where: { gymId_idempotencyKey: { gymId: gym.id, idempotencyKey } },
        });
        if (existing) {
          return toMovement(existing);
        }
        const product = await this.requireProduct(tx, gym.id, productId);
        const reserved = await reservedCount(tx, product.id, branchId, new Date());
        const current = await stockOnHand(tx, product, branchId);
        const next = nextStockOnHand(current, delta, reserved);
        await writeStock(tx, product, branchId, next);
        const movement = await tx.marketplaceStockMovement.create({
          data: {
            gymId: gym.id,
            productId: product.id,
            branchId,
            action,
            quantityBefore: current,
            quantityAfter: next,
            reservedBefore: reserved,
            reservedAfter: reserved,
            reason,
            actorUserId: ownerId,
            idempotencyKey,
          },
        });
        await this.activity?.event(tx, {
          actorId: ownerId,
          gymId: gym.id,
          entityType: 'inventory',
          entityId: product.id,
          action: 'inventory_adjusted',
          reason,
          oldValue: { quantity: current },
          newValue: { quantity: next },
        });
        if (!branchId) {
          await this.activity?.stockLow(tx, ownerId, gym.id, product.id, next - reserved);
        }
        return toMovement(movement);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const gym = await this.owned(ownerId);
      const existing = await this.prisma.marketplaceStockMovement.findUnique({
        where: { gymId_idempotencyKey: { gymId: gym.id, idempotencyKey } },
      });
      if (!existing) {
        throw error;
      }
      return toMovement(existing);
    }
  }

  async setBranchStock(ownerId: string, productId: string, branchId: string, body: object) {
    const reason = parseReason(body);
    const idempotencyKey = parseIdempotencyKey(readField(body, 'idempotencyKey'));
    const record = asRecord(body);
    if (typeof record.stockOnHand !== 'number' || !Number.isInteger(record.stockOnHand) || record.stockOnHand < 0) {
      throw new ConflictException('Stock cannot be negative');
    }
    const availability = record.availability === undefined ? true : record.availability === true;
    const product = parseId(productId);
    const branch = parseId(branchId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedIn(tx, ownerId);
      const existing = await tx.marketplaceStockMovement.findUnique({
        where: { gymId_idempotencyKey: { gymId: gym.id, idempotencyKey } },
      });
      if (existing) {
        return toMovement(existing);
      }
      const branchRow = await tx.gymBranch.findFirst({ where: { id: branch, gymId: gym.id } });
      if (!branchRow) {
        throw new NotFoundException('Gym branch was not found');
      }
      const item = await this.requireProduct(tx, gym.id, product);
      const reserved = await reservedCount(tx, item.id, branch, new Date());
      if ((record.stockOnHand as number) < reserved) {
        throw new ConflictException('Stock cannot fall below reserved quantity');
      }
      const current = await tx.marketplaceBranchStock.findUnique({
        where: { productId_branchId: { productId: product, branchId: branch } },
      });
      await tx.marketplaceBranchStock.upsert({
        where: { productId_branchId: { productId: product, branchId: branch } },
        create: { productId: product, branchId: branch, stockOnHand: record.stockOnHand as number, availability },
        update: { stockOnHand: record.stockOnHand as number, availability },
      });
      const rows = await tx.marketplaceBranchStock.findMany({ where: { productId: product } });
      await tx.marketplaceProduct.update({
        where: { id: product },
        data: { quantity: rows.reduce((sum, row) => sum + row.stockOnHand, 0) },
      });
      const movement = await tx.marketplaceStockMovement.create({
        data: {
          gymId: gym.id,
          productId: product,
          branchId: branch,
          action: 'correction',
          quantityBefore: current?.stockOnHand ?? 0,
          quantityAfter: record.stockOnHand as number,
          reservedBefore: reserved,
          reservedAfter: reserved,
          reason,
          actorUserId: ownerId,
          idempotencyKey,
        },
      });
      return toMovement(movement);
    });
  }

  private async owned(ownerId: string) {
    const gym = await this.prisma.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async ownedIn(tx: Db, ownerId: string) {
    const gym = await tx.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async requireProduct(tx: Db, gymId: string, productId: string) {
    const product = await tx.marketplaceProduct.findUnique({ where: { id: productId } });
    if (!product || product.gymId !== gymId) {
      throw new NotFoundException('Marketplace product was not found');
    }
    return product;
  }
}

export async function lockProduct(tx: Db, productId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "marketplace_products" WHERE id = CAST(${productId} AS uuid) FOR UPDATE`;
}

export async function reservedCount(tx: Db, productId: string, branchId: string | null, now: Date): Promise<number> {
  const rows = await tx.marketplaceReservation.findMany({ where: { productId } });
  return reservedUnits(
    rows.filter((row) => holdsStock(row, now) && (branchId === null || row.branchId === branchId)),
  );
}

async function stockOnHand(
  tx: Db,
  product: { id: string; quantity: number },
  branchId: string | null,
): Promise<number> {
  if (!branchId) {
    return product.quantity;
  }
  const row = await tx.marketplaceBranchStock.findUnique({
    where: { productId_branchId: { productId: product.id, branchId } },
  });
  return row?.stockOnHand ?? 0;
}

async function writeStock(
  tx: Db,
  product: { id: string; quantity: number },
  branchId: string | null,
  next: number,
): Promise<void> {
  if (!branchId) {
    await tx.marketplaceProduct.update({ where: { id: product.id }, data: { quantity: next } });
    return;
  }
  await tx.marketplaceBranchStock.update({
    where: { productId_branchId: { productId: product.id, branchId } },
    data: { stockOnHand: next },
  });
  const rows = await tx.marketplaceBranchStock.findMany({ where: { productId: product.id } });
  await tx.marketplaceProduct.update({
    where: { id: product.id },
    data: { quantity: rows.reduce((sum, row) => sum + row.stockOnHand, 0) },
  });
}

function toMovement(row: {
  id: string;
  productId: string;
  branchId: string | null;
  reservationId: string | null;
  action: string;
  quantityBefore: number;
  quantityAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  reason: string;
  actorUserId: string;
  createdAt: Date;
}) {
  return {
    id: row.id,
    productId: row.productId,
    branchId: row.branchId,
    reservationId: row.reservationId,
    action: row.action,
    quantityBefore: row.quantityBefore,
    quantityAfter: row.quantityAfter,
    reservedBefore: row.reservedBefore,
    reservedAfter: row.reservedAfter,
    reason: row.reason,
    actorUserId: row.actorUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function readField(body: object, key: string): unknown {
  return asRecord(body)[key];
}

function optionalId(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return parseId(value);
}

function asRecord(body: object): Record<string, unknown> {
  return body as Record<string, unknown>;
}
