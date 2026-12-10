import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { GYM_NOT_FOUND, parseId } from '../marketplace-rules.js';
import { entityTypeFor, reservationBuckets, separateMoney } from './marketplace-report.js';
import { MarketplaceActivityService } from './marketplace-activity.service.js';
import { MarketplaceService } from '../marketplace.service.js';

const OPEN_COMPLAINTS = ['submitted', 'investigating', 'escalated'];
const OPEN_CANCELLATIONS = ['requested', 'in_review'];
const PENDING_REFUNDS = ['requested', 'approved', 'refund_pending'];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class MarketplaceReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly marketplace: MarketplaceService,
    private readonly activity: MarketplaceActivityService,
  ) {}

  async adminReport() {
    const [listed, products, reservations, complaints, requests] = await Promise.all([
      this.marketplace.listGyms(),
      this.prisma.marketplaceProduct.findMany({ select: { status: true } }),
      this.prisma.marketplaceReservation.findMany({ select: { status: true } }),
      this.prisma.marketplaceComplaint.findMany({ select: { status: true } }),
      this.prisma.marketplaceProductRequest.findMany({ select: { id: true } }),
    ]);
    const buckets = reservationBuckets(reservations.map((row) => row.status));
    return {
      marketplaceEnabledGyms: listed.gyms.filter((gym) => gym.activityAllowed).length,
      marketplaceSubscribers: listed.gyms.filter((gym) => gym.addonActive).length,
      activeProducts: products.filter((row) => row.status === 'published').length,
      suspendedProducts: products.filter((row) => row.status === 'suspended').length,
      totalReservations: reservations.length,
      pendingVerifications: buckets.proofsAwaitingVerification,
      confirmedReservations: buckets.confirmedReservations,
      completedPickups: buckets.completedPickups,
      cancelledReservations: buckets.cancelledReservations,
      pendingComplaints: complaints.filter((row) => OPEN_COMPLAINTS.includes(row.status)).length,
      productRequests: requests.length,
    };
  }

  async ownerReport(ownerId: string) {
    const gym = await this.owned(ownerId);
    const [products, reservations, payments, cancellations, refunds, requests, complaints] = await Promise.all([
      this.prisma.marketplaceProduct.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceReservation.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceCounterPayment.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceCancellation.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceRefund.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceProductRequest.findMany({ where: { gymId: gym.id } }),
      this.prisma.marketplaceComplaint.findMany({ where: { gymId: gym.id } }),
    ]);
    const now = new Date();
    const buckets = reservationBuckets(reservations.map((row) => row.status));
    const outOfStock = products.filter(
      (product) => product.status === 'out_of_stock' || product.availability === false || product.quantity <= 0,
    ).length;
    return {
      totalProducts: products.length,
      activeListings: products.filter((row) => row.status === 'published').length,
      outOfStockProducts: outOfStock,
      pendingReservations: buckets.pendingReservations,
      proofsAwaitingVerification: buckets.proofsAwaitingVerification,
      readyForPickup: buckets.readyForPickup,
      completedPickups: buckets.completedPickups,
      money: separateMoney(reservations, payments),
      cancellationRequests: cancellations.filter((row) => OPEN_CANCELLATIONS.includes(row.status)).length,
      refundsPending: refunds.filter((row) => PENDING_REFUNDS.includes(row.status)).length,
      productRequests: requests.length,
      complaintTickets: complaints.filter((row) => OPEN_COMPLAINTS.includes(row.status)).length,
      generatedAt: now.toISOString(),
    };
  }

  async adminAudit() {
    const rows = await this.prisma.marketplaceChange.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    return { events: rows.map(toAudit) };
  }

  async ownerAudit(ownerId: string) {
    const gym = await this.owned(ownerId);
    const rows = await this.prisma.marketplaceChange.findMany({
      where: { gymId: gym.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { events: rows.map(toAudit) };
  }

  async adminNotifications(actorId: string) {
    await this.expiringSubscriptions(actorId);
    const rows = await this.prisma.marketplaceNotification.findMany({
      where: { audience: 'super_admin' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { notifications: rows.map(toNotification) };
  }

  async ownerNotifications(ownerId: string) {
    const gym = await this.owned(ownerId);
    await this.expiringForGym(ownerId, gym.id);
    const rows = await this.prisma.marketplaceNotification.findMany({
      where: { audience: 'owner', gymId: gym.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { notifications: rows.map(toNotification) };
  }

  async readAdmin(id: string) {
    const row = await this.prisma.marketplaceNotification.findUnique({ where: { id: parseId(id) } });
    if (!row || row.audience !== 'super_admin') {
      throw new NotFoundException('Notification was not found');
    }
    const updated = row.readAt ? row : await this.prisma.marketplaceNotification.update({ where: { id: row.id }, data: { readAt: new Date() } });
    return toNotification(updated);
  }

  async readOwner(ownerId: string, id: string) {
    const gym = await this.owned(ownerId);
    const row = await this.prisma.marketplaceNotification.findUnique({ where: { id: parseId(id) } });
    if (!row || row.audience !== 'owner' || row.gymId !== gym.id) {
      throw new NotFoundException('Notification was not found');
    }
    const updated = row.readAt ? row : await this.prisma.marketplaceNotification.update({ where: { id: row.id }, data: { readAt: new Date() } });
    return toNotification(updated);
  }

  private async expiringSubscriptions(actorId: string) {
    const rows = await this.prisma.marketplaceAddonSubscription.findMany({ where: { status: { in: ['active', 'trialing'] } } });
    const now = new Date();
    for (const row of rows) {
      if (!row.currentPeriodEnd) {
        continue;
      }
      const end = row.currentPeriodEnd.getTime();
      if (end > now.getTime() && end <= now.getTime() + WEEK_MS) {
        await this.activity.notify(this.prisma, {
          gymId: row.gymId,
          audience: 'super_admin',
          kind: 'subscription_expiring',
          entityType: 'subscription',
          entityId: row.id,
          title: 'Marketplace subscription is expiring',
        });
        await this.activity.notify(this.prisma, {
          gymId: row.gymId,
          audience: 'owner',
          kind: 'subscription_expiring',
          entityType: 'subscription',
          entityId: row.id,
          title: 'Marketplace subscription is expiring',
        });
      }
    }
    void actorId;
  }

  private async expiringForGym(actorId: string, gymId: string) {
    const rows = await this.prisma.marketplaceAddonSubscription.findMany({ where: { gymId, status: { in: ['active', 'trialing'] } } });
    const now = new Date();
    for (const row of rows) {
      if (!row.currentPeriodEnd) {
        continue;
      }
      const end = row.currentPeriodEnd.getTime();
      if (end > now.getTime() && end <= now.getTime() + WEEK_MS) {
        await this.activity.notify(this.prisma, {
          gymId,
          audience: 'owner',
          kind: 'subscription_expiring',
          entityType: 'subscription',
          entityId: row.id,
          title: 'Marketplace subscription is expiring',
        });
      }
    }
    void actorId;
  }

  private async owned(ownerId: string) {
    const gym = await this.prisma.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }
}

function toAudit(row: {
  actorUserId: string;
  gymId: string | null;
  entityType: string | null;
  entityId: string | null;
  action: string;
  oldValue: unknown;
  newValue: unknown;
  reason: string;
  createdAt: Date;
}) {
  return {
    actorId: row.actorUserId,
    gymId: row.gymId,
    entityType: entityTypeFor(row.action, row.entityType),
    entityId: row.entityId,
    action: row.action,
    oldValue: row.oldValue ?? null,
    newValue: row.newValue ?? null,
    reason: row.reason,
    timestamp: row.createdAt.toISOString(),
  };
}

function toNotification(row: {
  id: string;
  gymId: string | null;
  audience: string;
  kind: string;
  entityType: string;
  entityId: string;
  title: string;
  readAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    gymId: row.gymId,
    audience: row.audience,
    kind: row.kind,
    entityType: row.entityType,
    entityId: row.entityId,
    title: row.title,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
