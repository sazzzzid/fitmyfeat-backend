import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceAddonService } from './marketplace-addon.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const ACTOR = '55555555-5555-4555-8555-555555555555';

describe('MarketplaceAddonService', () => {
  const db = fakeAddonDb();
  const service = new MarketplaceAddonService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, status: 'active', gymName: 'Iron Works' });
    db.users.set(ACTOR, { email: 'admin@gym.test' });
    db.subscriptions.push(baseSubscription());
  });

  it('keeps the purchased price when the catalog price changes', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    const assigned = await service.assign(ACTOR, GYM, { billingInterval: 'monthly', reason: 'assign' });
    expect(assigned.subscription?.pricePaise).toBe(10000);
    await service.updateCatalog(ACTOR, { monthlyPricePaise: 25000, reason: 'raise prices' });
    const after = await service.gymAddon(GYM);
    expect(after.subscription?.pricePaise).toBe(10000);
    expect(after.catalog?.monthlyPricePaise).toBe(25000);
    expect(after.renewal?.catalogPriceAppliesToCurrentPeriod).toBe(false);
    const renewed = await service.renew(ACTOR, GYM, { reason: 'renew' });
    expect(renewed.subscription?.pricePaise).toBe(10000);
  });

  it('rejects a second active add-on for the same gym and period', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await service.assign(ACTOR, GYM, { billingInterval: 'monthly', reason: 'first' });
    await expect(
      service.assign(ACTOR, GYM, { billingInterval: 'yearly', reason: 'second' }),
    ).rejects.toThrow('A marketplace add-on is already active for this period');
    expect(db.addons).toHaveLength(1);
    expect(db.changes.filter((row) => row.action === 'addon_assigned')).toHaveLength(1);
  });

  it('rejects a second catalog', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await expect(service.createCatalog(ACTOR, prices({ reason: 'again' }))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('allows marketplace from the base plan without a purchased add-on', async () => {
    db.subscriptions[0]!.featureFlags = ['marketplace'];
    const view = await service.gymAddon(GYM);
    expect(view.includedInPlan).toBe(true);
    expect(view.purchasedSeparately).toBe(false);
    expect(view.addonActive).toBe(true);
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await expect(
      service.request(OWNER, { billingInterval: 'monthly' }),
    ).rejects.toThrow('Marketplace is already included in the current plan');
    expect(db.addons).toHaveLength(0);
  });

  it('keeps marketplace unavailable when the base subscription is expired', async () => {
    db.subscriptions[0]!.currentPeriodEnd = new Date('2000-01-01T00:00:00.000Z');
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    db.addons.push({
      id: randomUUID(),
      gymId: GYM,
      catalogId: 'catalog',
      source: 'purchased',
      status: 'active',
      billingInterval: 'monthly',
      pricePaise: 10000,
      currentPeriodStart: new Date('2098-01-01T00:00:00.000Z'),
      currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
      createdAt: new Date('2098-01-01T00:00:00.000Z'),
    });
    const view = await service.gymAddon(GYM);
    expect(view.baseSubscriptionStatus).toBe('expired');
    expect(view.purchasedSeparately).toBe(true);
    expect(view.addonActive).toBe(false);
    expect(view.subscription?.status).toBe('active');
  });

  it('grants complimentary access until the expiry and then reports it expired', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    const granted = await service.complimentary(ACTOR, GYM, {
      expiresAt: '2099-01-01T00:00:00.000Z',
      reason: 'launch gift',
    });
    expect(granted.addonActive).toBe(true);
    expect(granted.purchasedSeparately).toBe(false);
    expect(granted.subscription?.source).toBe('complimentary');
    expect(granted.subscription?.pricePaise).toBeNull();
    db.addons[0]!.currentPeriodEnd = new Date('2000-01-01T00:00:00.000Z');
    const expired = await service.gymAddon(GYM);
    expect(expired.addonActive).toBe(false);
    expect(expired.subscription?.status).toBe('expired');
  });

  it('rejects an owner request while the gym is inactive', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    db.gyms.get(GYM)!.status = 'inactive';
    await expect(service.request(OWNER, { billingInterval: 'monthly' })).rejects.toThrow(
      'Marketplace add-on requires an active gym',
    );
    expect(db.addons).toHaveLength(0);
  });

  it('marks the snapshotted request paid and does not pick up a later catalog price', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await service.request(OWNER, { billingInterval: 'quarterly' });
    await service.updateCatalog(ACTOR, { quarterlyPricePaise: 99999, reason: 'later' });
    const paid = await service.markPaid(ACTOR, GYM, { reason: 'received cash' });
    expect(paid.pendingPayment).toBeNull();
    expect(paid.subscription?.status).toBe('active');
    expect(paid.subscription?.pricePaise).toBe(27000);
    expect(paid.purchasedSeparately).toBe(true);
    expect(db.changes.some((row) => row.action === 'addon_marked_paid')).toBe(true);
  });

  it('revokes access without removing the add-on row', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await service.assign(ACTOR, GYM, { billingInterval: 'monthly', reason: 'assign' });
    const revoked = await service.revoke(ACTOR, GYM, { reason: 'chargeback' });
    expect(revoked.addonActive).toBe(false);
    expect(revoked.subscription?.status).toBe('revoked');
    expect(db.addons).toHaveLength(1);
  });

  it('hides a deactivated add-on from a new owner request and still renews the current one', async () => {
    await service.createCatalog(ACTOR, prices({ reason: 'create' }));
    await service.assign(ACTOR, GYM, { billingInterval: 'monthly', reason: 'assign' });
    await service.updateCatalog(ACTOR, { isActive: false, reason: 'close sales' });
    await expect(service.request(OWNER, { billingInterval: 'monthly' })).rejects.toThrow(
      'Marketplace add-on is not available',
    );
    const renewed = await service.renew(ACTOR, GYM, { reason: 'renew existing' });
    expect(renewed.catalog?.isActive).toBe(false);
    expect(renewed.subscription?.pricePaise).toBe(10000);
  });
});

function prices(extra: { reason: string }) {
  return {
    monthlyPricePaise: 10000,
    quarterlyPricePaise: 27000,
    yearlyPricePaise: 96000,
    trialDays: 14,
    ...extra,
  };
}

function baseSubscription() {
  return {
    id: randomUUID(),
    gymId: GYM,
    status: 'active' as const,
    currentPeriodEnd: new Date('2099-06-01T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    featureFlags: [] as string[],
    planName: 'Pro',
    maxMembers: null,
    maxStaff: null,
    maxBranches: null,
    plan: { code: 'pro' },
  };
}

interface AddonRow {
  id: string;
  gymId: string;
  catalogId: string;
  source: 'purchased' | 'complimentary' | 'trial';
  status: 'trialing' | 'pending_payment' | 'active' | 'suspended' | 'revoked';
  billingInterval: 'monthly' | 'quarterly' | 'yearly' | null;
  pricePaise: number | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  createdAt: Date;
}

function fakeAddonDb() {
  const gyms = new Map<string, { id: string; ownerId: string; status: string; gymName: string }>();
  const users = new Map<string, { email: string }>();
  const subscriptions: Array<ReturnType<typeof baseSubscription>> = [];
  const addons: AddonRow[] = [];
  const changes: Array<{ id: string; gymId: string | null; actorUserId: string; action: string; reason: string; createdAt: Date }> = [];
  let catalog: {
    id: string;
    code: string;
    monthlyPricePaise: number;
    quarterlyPricePaise: number;
    yearlyPricePaise: number;
    trialDays: number;
    isActive: boolean;
  } | null = null;

  const store = {
    gyms,
    subscriptions,
    addons,
    changes,
    users,
    marketplaceAddonCatalog: {
      findUnique: async () => catalog,
      create: async ({ data }: { data: { code: string; monthlyPricePaise: number; quarterlyPricePaise: number; yearlyPricePaise: number; trialDays: number; isActive: boolean } }) => {
        if (catalog) {
          throw new Prisma.PrismaClientKnownRequestError('unique', {
            code: 'P2002',
            clientVersion: 'test',
          });
        }
        catalog = { id: 'catalog', ...data };
        return catalog;
      },
      update: async ({ data }: { data: Record<string, unknown> }) => {
        if (!catalog) {
          throw new Error('missing catalog');
        }
        Object.assign(catalog, data);
        return catalog;
      },
    },
    marketplaceAddonSubscription: {
      findMany: async ({ where }: { where?: { gymId?: string } } = {}) =>
        addons.filter((row) => !where?.gymId || row.gymId === where.gymId),
      create: async ({ data }: { data: Omit<AddonRow, 'id' | 'createdAt'> }) => {
        if (addons.some((row) => row.gymId === data.gymId && row.status === data.status && (data.status === 'pending_payment' || data.status === 'trialing'))) {
          throw new Prisma.PrismaClientKnownRequestError('unique', {
            code: 'P2002',
            clientVersion: 'test',
          });
        }
        const row: AddonRow = { id: randomUUID(), createdAt: new Date(), ...data };
        addons.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<AddonRow> }) => {
        const row = addons.find((item) => item.id === where.id);
        if (!row) {
          throw new Error('missing addon');
        }
        Object.assign(row, data);
        return row;
      },
    },
    gym: {
      findUnique: async ({ where }: { where: { id?: string; ownerId?: string } }) => {
        if (where.id) {
          return gyms.get(where.id) ?? null;
        }
        return [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null;
      },
    },
    subscription: {
      findMany: async ({ where }: { where?: { gymId?: string } } = {}) =>
        subscriptions.filter((row) => !where?.gymId || row.gymId === where.gymId),
    },
    marketplaceChange: {
      create: async ({ data }: { data: { actorUserId: string; gymId: string | null; action: string; reason: string } }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        changes.push(row);
        return row;
      },
      findMany: async () =>
        changes.map((row) => ({ ...row, actor: { email: users.get(row.actorUserId)?.email ?? null } })),
    },
    $queryRaw: async () => [],
    reset() {
      gyms.clear();
      users.clear();
      subscriptions.length = 0;
      addons.length = 0;
      changes.length = 0;
      catalog = null;
    },
  };
  return {
    ...store,
    $transaction: async <T>(callback: (tx: typeof store) => Promise<T>) => callback(store),
  };
}
