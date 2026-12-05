import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { LOW_STOCK_UNITS } from './marketplace-report.js';

type Db = Prisma.TransactionClient | PrismaService;

export interface ActivityEvent {
  actorId: string;
  gymId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  reason: string;
  oldValue?: Prisma.InputJsonValue | null;
  newValue?: Prisma.InputJsonValue | null;
  notify?: { audience: 'owner' | 'super_admin'; kind: string; title: string };
}

@Injectable()
export class MarketplaceActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async event(db: Db, input: ActivityEvent): Promise<void> {
    await db.marketplaceChange.create({
      data: {
        actorUserId: input.actorId,
        gymId: input.gymId,
        action: input.action,
        reason: input.reason,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: input.oldValue ?? undefined,
        newValue: input.newValue ?? undefined,
      },
    });
    if (input.notify && input.gymId) {
      await this.notify(db, {
        gymId: input.gymId,
        audience: input.notify.audience,
        kind: input.notify.kind,
        entityType: input.entityType,
        entityId: input.entityId,
        title: input.notify.title,
      });
    }
  }

  async notify(
    db: Db,
    input: { gymId: string; audience: 'owner' | 'super_admin'; kind: string; entityType: string; entityId: string; title: string },
  ): Promise<void> {
    const existing = await db.marketplaceNotification.findFirst({
      where: {
        gymId: input.gymId,
        audience: input.audience,
        kind: input.kind,
        entityId: input.entityId,
        readAt: null,
      },
    });
    if (existing) {
      return;
    }
    await db.marketplaceNotification.create({ data: input });
  }

  async stockLow(db: Db, actorId: string, gymId: string, productId: string, available: number): Promise<void> {
    if (available > LOW_STOCK_UNITS) {
      return;
    }
    await this.notify(db, {
      gymId,
      audience: 'owner',
      kind: 'stock_low',
      entityType: 'product',
      entityId: productId,
      title: available <= 0 ? 'Product is out of stock' : 'Product stock is low',
    });
    await db.marketplaceChange.create({
      data: {
        actorUserId: actorId,
        gymId,
        action: 'stock_low',
        reason: 'Product stock is low',
        entityType: 'inventory',
        entityId: productId,
        newValue: { available },
      },
    });
  }
}
