import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Gym, MarketplaceAddonCatalog, MarketplaceAddonSubscription } from '@prisma/client';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { subscriptionFacts } from './marketplace-access.js';
import {
  ADDON_BASE_REQUIRED,
  ADDON_CANNOT_REACTIVATE,
  ADDON_CANNOT_RENEW,
  ADDON_CANNOT_REVOKE,
  ADDON_CANNOT_SUSPEND,
  ADDON_CODE,
  ADDON_DUPLICATE,
  ADDON_EXISTS,
  ADDON_GYM_INACTIVE,
  ADDON_INCLUDED,
  ADDON_NOT_FOUND,
  ADDON_PAYMENT_NOT_PENDING,
  ADDON_TRIAL_UNCONFIGURED,
  ADDON_TRIAL_USED,
  ADDON_UNAVAILABLE,
  addonBlocksAnother,
  asBillingInterval,
  isAddonInEffect,
  parseCatalogCreate,
  parseCatalogUpdate,
  parseAddonInterval,
  parseExpiresAt,
  periodEndFor,
  priceForInterval,
  renewedPeriod,
  reportedAddonStatus,
  trialEnd,
  type AddonPeriod,
} from './marketplace-addon.js';
import { GYM_NOT_FOUND, parseId, parseReason } from './marketplace-rules.js';

const HISTORY_LIMIT = 100;

type Db = Prisma.TransactionClient;

@Injectable()
export class MarketplaceAddonService {
  constructor(private readonly prisma: PrismaService) {}

  async getCatalog() {
    const catalog = await this.prisma.marketplaceAddonCatalog.findUnique({
      where: { code: ADDON_CODE },
    });
    if (!catalog) {
      throw new NotFoundException(ADDON_NOT_FOUND);
    }
    return toCatalog(catalog);
  }

  async createCatalog(actorId: string, body: object) {
    const values = parseCatalogCreate(body);
    const reason = parseReason(body);
    try {
      const catalog = await this.prisma.$transaction(async (tx) => {
        const created = await tx.marketplaceAddonCatalog.create({
          data: { code: ADDON_CODE, ...values },
        });
        await this.record(tx, actorId, null, 'addon_catalog_created', reason);
        return created;
      });
      return toCatalog(catalog);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ADDON_EXISTS);
      }
      throw error;
    }
  }

  async updateCatalog(actorId: string, body: object) {
    const values = parseCatalogUpdate(body);
    const reason = parseReason(body);
    const catalog = await this.prisma.$transaction(async (tx) => {
      const existing = await this.requireCatalog(tx);
      const updated = await tx.marketplaceAddonCatalog.update({
        where: { id: existing.id },
        data: values,
      });
      await this.record(tx, actorId, null, 'addon_catalog_updated', reason);
      return updated;
    });
    return toCatalog(catalog);
  }

  async gymAddon(gymId: string) {
    const id = parseId(gymId);
    const gym = await this.prisma.gym.findUnique({ where: { id } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return this.viewForGym(gym);
  }

  async history(gymId: string) {
    const id = parseId(gymId);
    const gym = await this.prisma.gym.findUnique({ where: { id } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    const [rows, changes] = await Promise.all([
      this.prisma.marketplaceAddonSubscription.findMany({
        where: { gymId: id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.marketplaceChange.findMany({
        where: { gymId: id, action: { startsWith: 'addon_' } },
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: HISTORY_LIMIT,
      }),
    ]);
    const now = new Date();
    return {
      subscriptions: rows.map((row) => toHistoryRow(row, now)),
      changes: changes.map((row) => ({
        id: row.id,
        actorUserId: row.actorUserId,
        actorEmail: row.actor.email,
        action: row.action,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async assign(actorId: string, gymId: string, body: object) {
    const interval = parseAddonInterval(readInterval(body));
    const reason = parseReason(body);
    return this.grant(actorId, gymId, reason, 'addon_assigned', false, false, (catalog, now) => ({
      source: 'purchased' as const,
      status: 'active' as const,
      billingInterval: asBillingInterval(interval),
      pricePaise: priceForInterval(catalog, interval),
      currentPeriodStart: now,
      currentPeriodEnd: periodEndFor(now, interval),
    }));
  }

  async request(ownerId: string, body: object) {
    const interval = parseAddonInterval(readInterval(body));
    return this.grant(
      ownerId,
      null,
      'Owner requested marketplace activation',
      'addon_requested',
      true,
      false,
      (catalog) => ({
        source: 'purchased' as const,
        status: 'pending_payment' as const,
        billingInterval: asBillingInterval(interval),
        pricePaise: priceForInterval(catalog, interval),
        currentPeriodStart: null,
        currentPeriodEnd: null,
      }),
      ownerId,
    );
  }

  async markPaid(actorId: string, gymId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockGym(tx, id);
      await this.requireGym(tx, id);
      const pending = (await this.rows(tx, id)).find((row) => row.status === 'pending_payment');
      if (!pending || !pending.billingInterval) {
        throw new ConflictException(ADDON_PAYMENT_NOT_PENDING);
      }
      const now = new Date();
      await tx.marketplaceAddonSubscription.update({
        where: { id: pending.id },
        data: {
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: periodEndFor(now, pending.billingInterval),
        },
      });
      await this.record(tx, actorId, id, 'addon_marked_paid', reason);
      return this.viewIn(tx, id);
    });
  }

  async renew(actorId: string, gymId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockGym(tx, id);
      await this.requireGym(tx, id);
      const now = new Date();
      const rows = await this.rows(tx, id);
      if (rows.some((item) => item.status === 'pending_payment')) {
        throw new ConflictException(ADDON_DUPLICATE);
      }
      const row = [...rows]
        .reverse()
        .find((item) => item.source === 'purchased' && item.status === 'active' && item.billingInterval);
      if (!row || !row.billingInterval) {
        throw new ConflictException(ADDON_CANNOT_RENEW);
      }
      const period = renewedPeriod(toPeriod(row), row.billingInterval, now);
      await tx.marketplaceAddonSubscription.update({
        where: { id: row.id },
        data: { currentPeriodStart: period.start, currentPeriodEnd: period.end },
      });
      await this.record(tx, actorId, id, 'addon_renewed', reason);
      return this.viewIn(tx, id);
    });
  }

  async suspend(actorId: string, gymId: string, body: object) {
    return this.setStatus(actorId, gymId, body, 'addon_suspended', (row, now) => {
      if (!isAddonInEffect(toPeriod(row), now)) {
        throw new ConflictException(ADDON_CANNOT_SUSPEND);
      }
      return { status: 'suspended' as const };
    });
  }

  async reactivate(actorId: string, gymId: string, body: object) {
    return this.setStatus(actorId, gymId, body, 'addon_reactivated', (row, now) => {
      if (
        row.status !== 'suspended' ||
        row.currentPeriodEnd === null ||
        row.currentPeriodEnd.getTime() <= now.getTime()
      ) {
        throw new ConflictException(ADDON_CANNOT_REACTIVATE);
      }
      return { status: row.source === 'trial' ? ('trialing' as const) : ('active' as const) };
    });
  }

  async revoke(actorId: string, gymId: string, body: object) {
    return this.setStatus(actorId, gymId, body, 'addon_revoked', (row, now) => {
      if (!addonBlocksAnother(toPeriod(row), now)) {
        throw new ConflictException(ADDON_CANNOT_REVOKE);
      }
      return { status: 'revoked' as const };
    });
  }

  async complimentary(actorId: string, gymId: string, body: object) {
    const reason = parseReason(body);
    const expiresAt = parseExpiresAt(readField(body, 'expiresAt'), new Date());
    return this.grant(actorId, gymId, reason, 'addon_complimentary_granted', false, false, (_catalog, now) => ({
      source: 'complimentary' as const,
      status: 'active' as const,
      billingInterval: null,
      pricePaise: null,
      currentPeriodStart: now,
      currentPeriodEnd: expiresAt,
    }));
  }

  async startTrial(actorId: string, gymId: string | null, body: object, owner: boolean) {
    const reason = owner ? 'Owner started marketplace trial' : parseReason(body);
    return this.grant(actorId, gymId, reason, 'addon_trial_started', owner, true, (catalog, now) => ({
      source: 'trial' as const,
      status: 'trialing' as const,
      billingInterval: null,
      pricePaise: 0,
      currentPeriodStart: now,
      currentPeriodEnd: trialEnd(now, catalog.trialDays),
    }), owner ? actorId : undefined);
  }

  async ownerAddon(ownerId: string) {
    const gym = await this.prisma.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return this.viewForGym(gym);
  }

  private async grant(
    actorId: string,
    gymId: string | null,
    reason: string,
    action: string,
    owner: boolean,
    trial: boolean,
    build: (
      catalog: MarketplaceAddonCatalog,
      now: Date,
    ) => {
      source: 'purchased' | 'complimentary' | 'trial';
      status: 'pending_payment' | 'active' | 'trialing';
      billingInterval: ReturnType<typeof asBillingInterval> | null;
      pricePaise: number | null;
      currentPeriodStart: Date | null;
      currentPeriodEnd: Date | null;
    },
    ownerId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const gym = ownerId
        ? await this.ownedGym(tx, ownerId)
        : await this.requireGym(tx, parseId(gymId));
      await this.lockGym(tx, gym.id);
      const now = new Date();
      const catalog = await this.requireCatalog(tx);
      await this.assertGrant(tx, gym, catalog, owner, now, trial);
      const values = build(catalog, now);
      try {
        await tx.marketplaceAddonSubscription.create({
          data: { gymId: gym.id, catalogId: catalog.id, ...values },
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            values.source === 'trial' ? ADDON_TRIAL_USED : ADDON_DUPLICATE,
          );
        }
        throw error;
      }
      await this.record(tx, actorId, gym.id, action, reason);
      return this.viewIn(tx, gym.id);
    });
  }

  private async setStatus(
    actorId: string,
    gymId: string,
    body: object,
    action: string,
    change: (
      row: MarketplaceAddonSubscription,
      now: Date,
    ) => { status: 'suspended' | 'active' | 'trialing' | 'revoked' },
  ) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockGym(tx, id);
      await this.requireGym(tx, id);
      const now = new Date();
      const target = [...(await this.rows(tx, id))]
        .reverse()
        .find((row) => addonBlocksAnother(toPeriod(row), now));
      if (!target) {
        throw new ConflictException(
          action === 'addon_suspended'
            ? ADDON_CANNOT_SUSPEND
            : action === 'addon_reactivated'
              ? ADDON_CANNOT_REACTIVATE
              : ADDON_CANNOT_REVOKE,
        );
      }
      if (action === 'addon_reactivated' && target.status !== 'suspended') {
        throw new ConflictException(ADDON_CANNOT_REACTIVATE);
      }
      const next = change(target, now);
      await tx.marketplaceAddonSubscription.update({
        where: { id: target.id },
        data: next,
      });
      await this.record(tx, actorId, id, action, reason);
      return this.viewIn(tx, id);
    });
  }

  private async assertGrant(
    tx: Db,
    gym: Gym,
    catalog: MarketplaceAddonCatalog,
    owner: boolean,
    now: Date,
    trial: boolean,
  ): Promise<void> {
    if (owner && gym.status !== 'active') {
      throw new ConflictException(ADDON_GYM_INACTIVE);
    }
    if (owner && !catalog.isActive) {
      throw new ConflictException(ADDON_UNAVAILABLE);
    }
    const subscriptions = await tx.subscription.findMany({
      where: { gymId: gym.id },
      include: { plan: { select: { code: true } } },
    });
    const facts = subscriptionFacts(subscriptions, now);
    if (facts.subscriptionStatus !== 'active' && facts.subscriptionStatus !== 'trialing') {
      throw new ConflictException(ADDON_BASE_REQUIRED);
    }
    if (facts.includedInPlan) {
      throw new ConflictException(ADDON_INCLUDED);
    }
    const rows = await this.rows(tx, gym.id);
    if (trial && catalog.trialDays < 1) {
      throw new ConflictException(ADDON_TRIAL_UNCONFIGURED);
    }
    if (trial && rows.some((row) => row.source === 'trial' || row.status === 'trialing')) {
      throw new ConflictException(ADDON_TRIAL_USED);
    }
    if (rows.some((row) => addonBlocksAnother(toPeriod(row), now))) {
      throw new ConflictException(ADDON_DUPLICATE);
    }
  }

  private async viewForGym(gym: Gym) {
    const [catalog, subscriptions, addons] = await Promise.all([
      this.prisma.marketplaceAddonCatalog.findUnique({ where: { code: ADDON_CODE } }),
      this.prisma.subscription.findMany({
        where: { gymId: gym.id },
        include: { plan: { select: { code: true } } },
      }),
      this.prisma.marketplaceAddonSubscription.findMany({
        where: { gymId: gym.id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return toView(gym, catalog, subscriptions, addons, new Date());
  }

  private async viewIn(tx: Db, gymId: string) {
    const gym = await this.requireGym(tx, gymId);
    const [catalog, subscriptions, addons] = await Promise.all([
      tx.marketplaceAddonCatalog.findUnique({ where: { code: ADDON_CODE } }),
      tx.subscription.findMany({
        where: { gymId },
        include: { plan: { select: { code: true } } },
      }),
      tx.marketplaceAddonSubscription.findMany({
        where: { gymId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return toView(gym, catalog, subscriptions, addons, new Date());
  }

  private async rows(tx: Db, gymId: string): Promise<MarketplaceAddonSubscription[]> {
    return tx.marketplaceAddonSubscription.findMany({
      where: { gymId },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async requireCatalog(tx: Db): Promise<MarketplaceAddonCatalog> {
    const catalog = await tx.marketplaceAddonCatalog.findUnique({ where: { code: ADDON_CODE } });
    if (!catalog) {
      throw new NotFoundException(ADDON_NOT_FOUND);
    }
    return catalog;
  }

  private async requireGym(tx: Db, gymId: string): Promise<Gym> {
    const gym = await tx.gym.findUnique({ where: { id: gymId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async ownedGym(tx: Db, ownerId: string): Promise<Gym> {
    const gym = await tx.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async lockGym(tx: Db, gymId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "gyms" WHERE id = CAST(${gymId} AS uuid) FOR UPDATE`;
  }

  private async record(
    tx: Db,
    actorId: string,
    gymId: string | null,
    action: string,
    reason: string,
  ): Promise<void> {
    await tx.marketplaceChange.create({
      data: { actorUserId: actorId, gymId, action, reason },
    });
  }
}

function readInterval(body: object): unknown {
  return readField(body, 'billingInterval');
}

function readField(body: object, key: string): unknown {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return undefined;
  }
  return (body as Record<string, unknown>)[key];
}

function toPeriod(row: MarketplaceAddonSubscription): AddonPeriod {
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    billingInterval: row.billingInterval,
    pricePaise: row.pricePaise,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    createdAt: row.createdAt,
  };
}

function toCatalog(catalog: MarketplaceAddonCatalog) {
  return {
    monthlyPricePaise: catalog.monthlyPricePaise,
    quarterlyPricePaise: catalog.quarterlyPricePaise,
    yearlyPricePaise: catalog.yearlyPricePaise,
    trialDays: catalog.trialDays,
    isActive: catalog.isActive,
  };
}

function toHistoryRow(row: MarketplaceAddonSubscription, now: Date) {
  return {
    id: row.id,
    source: row.source,
    status: reportedAddonStatus(toPeriod(row), now),
    billingInterval: row.billingInterval,
    pricePaise: row.pricePaise,
    validFrom: row.currentPeriodStart?.toISOString() ?? null,
    validUntil: row.currentPeriodEnd?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toView(
  gym: Gym,
  catalog: MarketplaceAddonCatalog | null,
  subscriptions: Parameters<typeof subscriptionFacts>[0],
  addons: MarketplaceAddonSubscription[],
  now: Date,
) {
  const periods = addons.map(toPeriod);
  const facts = subscriptionFacts(subscriptions, now, periods);
  const pending = periods.find((row) => row.status === 'pending_payment') ?? null;
  const current =
    [...periods].reverse().find((row) => addonBlocksAnother(row, now) || isAddonInEffect(row, now)) ??
    [...periods].reverse()[0] ??
    null;
  const purchased = [...periods].reverse().find((row) => row.source === 'purchased' && row.status === 'active');
  return {
    gymId: gym.id,
    gymStatus: gym.status,
    baseSubscriptionStatus: facts.subscriptionStatus,
    includedInPlan: facts.includedInPlan,
    purchasedSeparately: facts.purchasedSeparately,
    addonActive: facts.addonActive,
    catalog: catalog ? toCatalog(catalog) : null,
    subscription: current
      ? {
          id: current.id,
          source: current.source,
          status: reportedAddonStatus(current, now),
          billingInterval: current.billingInterval,
          pricePaise: current.pricePaise,
          validFrom: current.currentPeriodStart?.toISOString() ?? null,
          validUntil: current.currentPeriodEnd?.toISOString() ?? null,
        }
      : null,
    pendingPayment: pending
      ? {
          id: pending.id,
          billingInterval: pending.billingInterval,
          pricePaise: pending.pricePaise,
        }
      : null,
    renewal: renewalOf(purchased, catalog),
    trialAvailable: Boolean(
      catalog &&
        catalog.trialDays > 0 &&
        catalog.isActive &&
        facts.subscriptionStatus !== 'none' &&
        !facts.includedInPlan &&
        !periods.some((row) => row.source === 'trial' || row.status === 'trialing'),
    ),
  };
}

function renewalOf(
  row: AddonPeriod | undefined,
  catalog: MarketplaceAddonCatalog | null,
) {
  if (!row || !row.billingInterval || row.pricePaise === null) {
    return null;
  }
  const catalogPricePaise = catalog ? priceForInterval(catalog, row.billingInterval) : null;
  return {
    billingInterval: row.billingInterval,
    pricePaise: row.pricePaise,
    validUntil: row.currentPeriodEnd?.toISOString() ?? null,
    catalogPricePaise,
    catalogPriceAppliesToCurrentPeriod: false,
  };
}
