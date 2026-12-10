import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceService } from './marketplace.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const OWNER = '33333333-3333-4333-8333-333333333333';
const OTHER_OWNER = '44444444-4444-4444-8444-444444444444';
const ACTOR = '55555555-5555-4555-8555-555555555555';
const CATEGORY = '66666666-6666-4666-8666-666666666666';
const MEMBER = '77777777-7777-4777-8777-777777777777';
const OTHER_MEMBER = '78787878-7878-4878-8878-787878787878';
const BRANCH = '13131313-1313-4313-8313-131313131313';
const SECOND_BRANCH = '14141414-1414-4414-8414-141414141414';
const OTHER_BRANCH = '15151515-1515-4515-8515-151515151515';

describe('MarketplaceService', () => {
  const db = fakeDb();
  const service = new MarketplaceService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
  });

  it('rejects a permission change that has no reason and writes nothing', async () => {
    await expect(service.enableGym(ACTOR, GYM, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(db.changes).toHaveLength(0);
    expect(db.gates.size).toBe(0);
  });

  it('keeps one gym row when two admins change the same gym', async () => {
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, status: 'active', gymName: 'Iron Works' });
    await Promise.all([
      service.enableGym(ACTOR, GYM, { reason: 'open the gym' }),
      service.disableGym(ACTOR, GYM, { reason: 'close the gym' }),
    ]);
    expect(db.gates.size).toBe(1);
    expect(db.changes).toHaveLength(2);
    expect(db.changes.map((row) => row.reason).sort()).toEqual([
      'close the gym',
      'open the gym',
    ]);
  });

  it('does not create a second row when the gym is enabled again', async () => {
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, status: 'active', gymName: 'Iron Works' });
    await service.enableGym(ACTOR, GYM, { reason: 'first' });
    await service.disableGym(ACTOR, GYM, { reason: 'pause' });
    await service.enableGym(ACTOR, GYM, { reason: 'again' });
    expect(db.gates.size).toBe(1);
    expect(db.gates.get(GYM)?.permissionEnabled).toBe(true);
    expect(db.products.size).toBe(0);
  });

  it('stops new activity for every gym when the platform switch is off', async () => {
    await entitle(service);
    await entitle(service, OTHER, OTHER_OWNER);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    const otherProduct = await publishedProduct(service, OTHER_OWNER, 'Towel');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id));
    db.reservations.get(reservation.id)!.status = 'payment_verified';
    await service.updateSettings(ACTOR, { enabled: false, reason: 'maintenance' });

    await expect(
      service.createReservation(OTHER_OWNER, reservationBody(otherProduct.id, OTHER_MEMBER, OTHER_BRANCH)),
    ).rejects.toThrow('Marketplace activity is not allowed');
    await expect(
      service.createProduct(OWNER, catalogBody('Week pass', OWNER)),
    ).rejects.toThrow('Product management is not allowed');
    expect(db.products.size).toBe(2);
    expect(db.reservations.size).toBe(1);

    const ready = await service.markReady(OWNER, reservation.id);
    expect(ready.status).toBe('ready_for_pickup');
    expect(db.reservations.size).toBe(1);
    expect(db.products.size).toBe(2);
  });

  it('stops one gym without deleting its reservation or affecting another gym', async () => {
    await entitle(service);
    await entitle(service, OTHER, OTHER_OWNER);
    const mine = await publishedProduct(service, OWNER, 'Shaker');
    const reservation = await service.createReservation(OWNER, reservationBody(mine.id));
    await service.disableGym(ACTOR, GYM, { reason: 'review' });

    await expect(
      service.createReservation(OWNER, reservationBody(mine.id)),
    ).rejects.toBeInstanceOf(ConflictException);
    const otherProduct = await publishedProduct(service, OTHER_OWNER, 'Towel');
    const otherReservation = await service.createReservation(
      OTHER_OWNER,
      reservationBody(otherProduct.id, OTHER_MEMBER, OTHER_BRANCH),
    );
    expect(otherReservation.status).toBe('awaiting_payment');
    expect(db.reservations.has(reservation.id)).toBe(true);
    expect(db.products.has(mine.id)).toBe(true);
  });

  it('blocks publishing when the add-on is not on the in-effect subscription', async () => {
    await entitle(service);
    const product = await service.createProduct(OWNER, catalogBody('Day pass', OWNER));
    db.subscriptions[0]!.currentPeriodEnd = new Date('2000-01-01T00:00:00.000Z');
    await expect(service.publishProduct(OWNER, product.id)).rejects.toThrow(
      'Product management is not allowed',
    );
    const view = await service.ownerView(OWNER);
    expect(view.subscriptionStatus).toBe('expired');
    expect(view.conditions.addonActive).toBe(false);
    expect(view.availability).toBe(false);
  });

  it('blocks new products when the gym is suspended and still allows fulfilment', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id));
    db.reservations.get(reservation.id)!.status = 'payment_verified';
    db.gyms.get(GYM)!.status = 'suspended';

    await expect(
      service.createProduct(OWNER, { name: 'Week pass', categoryId: CATEGORY }),
    ).rejects.toBeInstanceOf(ConflictException);
    const view = await service.ownerView(OWNER);
    expect(view.fulfilment.reservations).toHaveLength(1);
    const ready = await service.markReady(OWNER, reservation.id);
    expect(ready.status).toBe('ready_for_pickup');
    expect(db.reservations.size).toBe(1);
  });

  it('blocks product edits when the owner grant is revoked and still accepts a reservation', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    await service.revokeProducts(ACTOR, GYM, { reason: 'owner left the desk' });

    await expect(
      service.updateProduct(OWNER, product.id, { name: 'Renamed' }),
    ).rejects.toThrow('Product management is not allowed');
    await expect(
      service.createProduct(OWNER, { name: 'New', categoryId: CATEGORY }),
    ).rejects.toThrow('Product management is not allowed');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id));
    expect(reservation.status).toBe('awaiting_payment');
    expect(db.products.get(product.id)?.name).toBe('Day pass');
  });

  it('preserves a paid reservation through marketplace suspension and allows cancel', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id));
    db.reservations.get(reservation.id)!.status = 'payment_verified';
    const suspended = await service.suspendGym(ACTOR, GYM, { reason: 'complaint' });
    expect(suspended.suspended).toBe(true);
    expect(suspended.suspensionReason).toBe('complaint');
    expect(suspended.activityAllowed).toBe(false);

    await expect(
      service.createReservation(OWNER, reservationBody(product.id)),
    ).rejects.toBeInstanceOf(ConflictException);
    const view = await service.ownerView(OWNER);
    expect(view.activationStatus).toBe('suspended');
    expect(view.suspensionReason).toBe('complaint');
    expect(view.fulfilment.reservations.map((row) => row.id)).toEqual([reservation.id]);
    expect(view.fulfilment.products.map((row) => row.id)).toEqual([product.id]);

    const cancelled = await service.cancelReservation(OWNER, reservation.id);
    expect(cancelled.status).toBe('cancelled');
    expect(db.reservations.size).toBe(1);
    expect(db.products.size).toBe(1);
    expect((await service.ownerReservations(OWNER)).reservations).toEqual([]);
  });

  it('deactivating a category does not delete products that already use it', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    await service.updateCategory(ACTOR, CATEGORY, { isActive: false });
    expect(db.products.get(product.id)?.status).toBe('published');
    await expect(
      service.createProduct(OWNER, catalogBody('Week pass', OWNER)),
    ).rejects.toThrow('Marketplace category is not allowed');
    expect(db.products.size).toBe(1);
  });

  it('does not reserve the last unit twice and does not reduce stock on hand', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Last unit');
    const stored = db.products.get(product.id) as { quantity?: number } | undefined;
    if (!stored) {
      throw new Error('missing product');
    }
    stored.quantity = 1;
    await service.createReservation(OWNER, reservationBody(product.id));
    await expect(
      service.createReservation(OWNER, reservationBody(product.id)),
    ).rejects.toThrow('Product is out of stock');
    expect(db.reservations.size).toBe(1);
    expect(stored.quantity).toBe(1);
  });

  it('records a stock correction when a product edit changes quantity and keeps reserved units', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Bands');
    await service.createReservation(OWNER, reservationBody(product.id, MEMBER, BRANCH, 3));
    await expect(service.updateProduct(OWNER, product.id, { quantity: 2 })).rejects.toThrow(
      'Stock cannot fall below reserved quantity',
    );
    expect(db.products.get(product.id)?.quantity).toBe(10);
    const updated = await service.updateProduct(OWNER, product.id, { quantity: 6 });
    expect(updated.quantity).toBe(6);
    expect(db.movements.filter((row) => row.action === 'correction')).toEqual([
      expect.objectContaining({ quantityBefore: 10, quantityAfter: 6, reservedBefore: 3, reservedAfter: 3 }),
    ]);
  });

  it('refuses a product-level quantity edit when stock is kept per branch', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Bands');
    db.branchStocks.push({ productId: product.id, branchId: BRANCH, stockOnHand: 10, availability: true });
    await expect(service.updateProduct(OWNER, product.id, { quantity: 4 })).rejects.toThrow(
      'Stock for this product is set per branch',
    );
    expect(db.products.get(product.id)?.quantity).toBe(10);
  });

  it('does not republish an out-of-stock product that has no units', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Bands');
    const empty = await service.updateProduct(OWNER, product.id, { quantity: 0 });
    expect(empty.status).toBe('out_of_stock');
    const stillEmpty = await service.updateProduct(OWNER, product.id, { availability: true });
    expect(stillEmpty.status).toBe('out_of_stock');
  });

  it('checks the reservation branch when the product is stocked per branch', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Bands');
    db.branchStocks.push({ productId: product.id, branchId: BRANCH, stockOnHand: 1, availability: true });
    await expect(
      service.createReservation(OWNER, reservationBody(product.id, MEMBER, BRANCH, 2)),
    ).rejects.toThrow('Product is out of stock');
    await expect(
      service.createReservation(OWNER, reservationBody(product.id, MEMBER, SECOND_BRANCH)),
    ).rejects.toThrow('Product is out of stock');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id, MEMBER, BRANCH));
    expect(reservation.branchId).toBe(BRANCH);
  });

  it('keeps an existing reservation when the purchased add-on period has ended', async () => {
    await entitle(service);
    db.subscriptions[0]!.featureFlags = [];
    db.addonRows.push({
      gymId: GYM,
      source: 'purchased',
      status: 'active',
      currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
    });
    const product = await publishedProduct(service, OWNER, 'Day pass');
    const reservation = await service.createReservation(OWNER, reservationBody(product.id));
    db.reservations.get(reservation.id)!.status = 'payment_verified';
    db.addonRows[0]!.currentPeriodEnd = new Date('2000-01-01T00:00:00.000Z');

    await expect(
      service.createReservation(OWNER, reservationBody(product.id)),
    ).rejects.toThrow('Marketplace activity is not allowed');
    const ready = await service.markReady(OWNER, reservation.id);
    expect(ready.status).toBe('ready_for_pickup');
    expect(db.reservations.size).toBe(1);
    expect(db.products.size).toBe(1);
  });

  it('keeps the UPI instructions that were copied onto a reservation', async () => {
    await entitle(service);
    const product = await publishedProduct(service, OWNER, 'Day pass');
    const created = await service.createReservation(OWNER, {
      ...reservationBody(product.id),
      paymentMethod: 'upi',
    });
    expect(created.upiId).toBe('gym@okbank');
    expect(created.paymentInstruction).toBe('Pay the gym');
    db.setSeller({
      status: 'active',
      upiId: 'new@okbank',
      beneficiaryName: 'Iron Works',
      paymentInstruction: 'New instruction',
      qrStoredName: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png',
    });
    const stored = db.reservations.get(created.id) as { upiId?: string; paymentInstruction?: string; sellingPricePaise?: number } | undefined;
    expect(stored?.upiId).toBe('gym@okbank');
    expect(stored?.paymentInstruction).toBe('Pay the gym');
    expect(stored?.sellingPricePaise).toBe(9000);
    await service.updateProduct(OWNER, product.id, { sellingPricePaise: 7000, regularPricePaise: 10000 });
    expect(stored?.sellingPricePaise).toBe(9000);
    db.setSeller({
      status: 'disabled',
      upiId: 'new@okbank',
      beneficiaryName: 'Iron Works',
      paymentInstruction: 'New instruction',
      qrStoredName: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png',
    });
    await expect(
      service.createReservation(OWNER, { ...reservationBody(product.id), paymentMethod: 'upi' }),
    ).rejects.toThrow('Payment profile is not active');
  });

  it('returns 404 for an unknown gym and does not write history', async () => {
    await expect(
      service.enableGym(ACTOR, '99999999-9999-4999-8999-999999999999', { reason: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.changes).toHaveLength(0);
  });
});

async function entitle(
  service: MarketplaceService,
  gymId = GYM,
  ownerId = OWNER,
): Promise<void> {
  const db = (service as unknown as { prisma: ReturnType<typeof fakeDb> }).prisma;
  db.gyms.set(gymId, {
    id: gymId,
    ownerId,
    status: 'active',
    gymName: gymId === GYM ? 'Iron Works' : 'Other Gym',
  });
  db.users.set(ACTOR, { email: 'admin@gym.test' });
  db.members.set(gymId === GYM ? MEMBER : OTHER_MEMBER, {
    id: gymId === GYM ? MEMBER : OTHER_MEMBER,
    gymId,
    accountStatus: 'active',
    leftAt: null,
  });
  if (gymId === GYM) {
    db.branches.set(BRANCH, { id: BRANCH, gymId });
    db.branches.set(SECOND_BRANCH, { id: SECOND_BRANCH, gymId });
  } else {
    db.branches.set(OTHER_BRANCH, { id: OTHER_BRANCH, gymId });
  }
  db.setSeller({
    status: 'active',
    upiId: 'gym@okbank',
    beneficiaryName: 'Iron Works',
    paymentInstruction: 'Pay the gym',
    qrStoredName: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png',
  });
  if (!db.categories.has(CATEGORY)) {
    db.categories.set(CATEGORY, {
      id: CATEGORY,
      name: 'Supplements',
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
  }
  db.subscriptions.push({
    id: randomUUID(),
    gymId,
    status: 'active',
    currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    featureFlags: ['marketplace'],
    planName: 'Pro',
    maxMembers: null,
    maxStaff: null,
    maxBranches: null,
    plan: { code: 'pro' },
  });
  await service.updateSettings(ACTOR, { enabled: true, reason: 'launch' });
  await service.enableGym(ACTOR, gymId, { reason: 'gym approved' });
  await service.grantProducts(ACTOR, gymId, { reason: 'owner can sell' });
}

async function publishedProduct(
  service: MarketplaceService,
  ownerId: string,
  name: string,
) {
  const product = await service.createProduct(ownerId, catalogBody(name, ownerId));
  return service.publishProduct(ownerId, product.id);
}

function reservationBody(productId: string, memberId = MEMBER, branchId = BRANCH, quantity = 1) {
  return {
    productId,
    memberId,
    branchId,
    quantity,
    confirmTerms: true,
    idempotencyKey: randomUUID(),
  };
}

function catalogBody(name: string, ownerId: string) {
  return {
    name,
    categoryId: CATEGORY,
    sku: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ownerId.slice(0, 8)}`,
    regularPricePaise: 10000,
    sellingPricePaise: 9000,
    quantity: 10,
    description: name,
  };
}

interface Gate {
  gymId: string;
  permissionEnabled: boolean;
  ownerPermissionGranted: boolean;
  suspendedAt: Date | null;
  suspensionReason: string | null;
  updatedAt: Date;
}

interface Change {
  id: string;
  gymId: string | null;
  actorUserId: string;
  action: string;
  reason: string;
  createdAt: Date;
}

interface AddonAccessRow {
  gymId: string;
  source: 'purchased' | 'complimentary' | 'trial';
  status: 'trialing' | 'pending_payment' | 'active' | 'suspended' | 'revoked';
  currentPeriodEnd: Date | null;
}

function fakeDb() {
  const gyms = new Map<string, { id: string; ownerId: string; status: string; gymName: string }>();
  const gates = new Map<string, Gate>();
  const categories = new Map<
    string,
    { id: string; name: string; isActive: boolean; createdAt: Date }
  >();
  const products = new Map<
    string,
    {
      id: string;
      gymId: string;
      categoryId: string;
      name: string;
      status: 'draft' | 'published';
      quantity?: number;
      createdAt: Date;
      updatedAt: Date;
    }
  >();
  const reservations = new Map<
    string,
    {
      id: string;
      gymId: string;
      productId: string;
      status: string;
      createdAt: Date;
      updatedAt: Date;
    }
  >();
  const members = new Map<string, { id: string; gymId: string; accountStatus: string; leftAt: Date | null }>();
  const branches = new Map<string, { id: string; gymId: string }>();
  const branchStocks: Array<{ productId: string; branchId: string; stockOnHand: number; availability: boolean }> = [];
  const movements: Array<Record<string, unknown>> = [];
  const changes: Change[] = [];
  const subscriptions: Array<Record<string, unknown> & { gymId: string; currentPeriodEnd: Date }> = [];
  const addonRows: AddonAccessRow[] = [];
  let seller: {
    status: string;
    upiId: string;
    beneficiaryName: string;
    paymentInstruction: string;
    qrStoredName: string | null;
  } | null = null;
  const reconciliations: Array<{ id: string; gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string }> = [];
  const users = new Map<string, { email: string }>();
  let setting: { id: string; enabled: boolean } | null = null;

  const db: {
    gyms: typeof gyms;
    gates: typeof gates;
    categories: typeof categories;
    products: typeof products;
    reservations: typeof reservations;
    changes: Change[];
    subscriptions: typeof subscriptions;
    addonRows: AddonAccessRow[];
    users: typeof users;
    members: typeof members;
    branches: typeof branches;
    branchStocks: typeof branchStocks;
    movements: typeof movements;
    member: { findUnique: (args: { where: { id: string } }) => Promise<unknown> };
    gymBranch: { findFirst: (args: { where: { id: string; gymId: string } }) => Promise<unknown> };
    marketplaceBranchStock: { findMany: (args: { where: { productId: string } }) => Promise<typeof branchStocks> };
    marketplaceProductImage: { findMany: () => Promise<unknown[]> };
    marketplaceContentPolicy: { findMany: () => Promise<Array<{ phrase: string }>> };
    marketplaceStockMovement: { create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }> };
    $queryRaw: () => Promise<unknown>;
    marketplaceSetting: {
      findUnique: () => Promise<{ id: string; enabled: boolean } | null>;
      upsert: (args: {
        create: { id: string; enabled: boolean };
        update: { enabled: boolean };
      }) => Promise<{ id: string; enabled: boolean }>;
    };
    marketplaceGym: {
      findUnique: (args: { where: { gymId: string } }) => Promise<Gate | null>;
      findMany: () => Promise<Gate[]>;
      upsert: (args: {
        where: { gymId: string };
        create: Partial<Gate> & { gymId: string };
        update: Partial<Gate>;
      }) => Promise<Gate>;
    };
    gym: {
      findUnique: (args: { where: { id?: string; ownerId?: string } }) => Promise<{
        id: string;
        ownerId: string;
        status: string;
        gymName: string;
      } | null>;
      findMany: () => Promise<Array<{ id: string; ownerId: string; status: string; gymName: string }>>;
    };
    subscription: {
      findMany: (args?: { where?: { gymId?: string } }) => Promise<typeof subscriptions>;
    };
    marketplaceAddonSubscription: {
      findMany: (args?: { where?: { gymId?: string } }) => Promise<AddonAccessRow[]>;
    };
    marketplaceSellerProfile: {
      findUnique: (args: { where: { gymId: string } }) => Promise<{
        status: string;
        upiId: string;
        beneficiaryName: string;
        paymentInstruction: string;
        qrStoredName: string | null;
      } | null>;
    };
    marketplaceReconciliation: {
      create: (args: { data: { gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string } }) => Promise<{ id: string }>;
    };
    reconciliations: Array<{ id: string; gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string }>;
    setSeller: (value: {
      status: string;
      upiId: string;
      beneficiaryName: string;
      paymentInstruction: string;
      qrStoredName: string | null;
    } | null) => void;
    marketplaceCategory: Record<string, unknown>;
    marketplaceProduct: Record<string, unknown>;
    marketplaceReservation: Record<string, unknown>;
    marketplaceChange: Record<string, unknown>;
    userAccount: Record<string, unknown>;
    $transaction: <T>(callback: (tx: never) => Promise<T>) => Promise<T>;
    reset: () => void;
  } = {
    gyms,
    gates,
    categories,
    products,
    reservations,
    changes,
    subscriptions,
    addonRows,
    reconciliations,
    setSeller(value) {
      seller = value;
    },
    users,
    members,
    branches,
    branchStocks,
    movements,
    member: {
      findUnique: async ({ where }: { where: { id: string } }) => members.get(where.id) ?? null,
    },
    gymBranch: {
      findFirst: async ({ where }: { where: { id: string; gymId: string } }) => {
        const branch = branches.get(where.id);
        return branch && branch.gymId === where.gymId ? branch : null;
      },
    },
    marketplaceBranchStock: {
      findMany: async ({ where }: { where: { productId: string } }) =>
        branchStocks.filter((row) => row.productId === where.productId),
    },
    marketplaceProductImage: {
      findMany: async () => [],
    },
    marketplaceContentPolicy: {
      findMany: async () => [],
    },
    marketplaceStockMovement: {
      create: async ({ data }: { data: Record<string, unknown> & { id?: string } }) => {
        movements.push(data);
        return { id: data.id ?? 'movement', ...data, createdAt: new Date() };
      },
    },
    $queryRaw: async () => [],
    marketplaceSetting: {
      findUnique: async () => setting,
      upsert: async ({
        create,
        update,
      }: {
        create: { id: string; enabled: boolean };
        update: { enabled: boolean };
      }) => {
        setting = setting ? { ...setting, ...update } : create;
        return setting;
      },
    },
    marketplaceGym: {
      findUnique: async ({ where }: { where: { gymId: string } }) => gates.get(where.gymId) ?? null,
      findMany: async () => [...gates.values()],
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { gymId: string };
        create: Partial<Gate> & { gymId: string };
        update: Partial<Gate>;
      }) => {
        const existing = gates.get(where.gymId);
        if (!existing) {
          const row: Gate = {
            permissionEnabled: false,
            ownerPermissionGranted: false,
            suspendedAt: null,
            suspensionReason: null,
            updatedAt: new Date(),
            ...create,
            gymId: where.gymId,
          };
          gates.set(row.gymId, row);
          return row;
        }
        Object.assign(existing, update, { updatedAt: new Date() });
        return existing;
      },
    },
    gym: {
      findUnique: async ({ where }: { where: { id?: string; ownerId?: string } }) => {
        if (where.id) {
          return gyms.get(where.id) ?? null;
        }
        return [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null;
      },
      findMany: async () => [...gyms.values()],
    },
    subscription: {
      findMany: async ({ where }: { where?: { gymId?: string } } = {}) =>
        subscriptions.filter((row) => !where?.gymId || row.gymId === where.gymId),
    },
    marketplaceAddonSubscription: {
      findMany: async ({ where }: { where?: { gymId?: string } } = {}) =>
        addonRows.filter((row) => !where?.gymId || row.gymId === where.gymId),
    },
    marketplaceSellerProfile: {
      findUnique: async () => seller,
    },
    marketplaceReconciliation: {
      create: async ({
        data,
      }: {
        data: { gymId: string; reservationId: string; expectedUpi: string; paidToUpi: string };
      }) => {
        const row = { id: randomUUID(), ...data };
        reconciliations.push(row);
        return row;
      },
    },
    marketplaceCategory: {
      findMany: async ({ where }: { where?: { isActive?: boolean } } = {}) =>
        [...categories.values()]
          .filter((row) => where?.isActive === undefined || row.isActive === where.isActive)
          .sort((left, right) => left.name.localeCompare(right.name)),
      findUnique: async ({ where }: { where: { id: string } }) => categories.get(where.id) ?? null,
      create: async ({ data }: { data: { name: string } }) => {
        if ([...categories.values()].some((row) => row.name === data.name)) {
          const error = new Error('unique');
          error.name = 'PrismaClientKnownRequestError';
          throw error;
        }
        const row = {
          id: randomUUID(),
          name: data.name,
          isActive: true,
          createdAt: new Date(),
        };
        categories.set(row.id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { name?: string; isActive?: boolean };
      }) => {
        const row = categories.get(where.id);
        if (!row) {
          throw new Error('missing category');
        }
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceProduct: {
      findMany: async ({
        where,
      }: {
        where?: { gymId?: string; id?: { in: string[] } };
      } = {}) =>
        [...products.values()].filter((row) => {
          if (where?.gymId && row.gymId !== where.gymId) {
            return false;
          }
          if (where?.id?.in && !where.id.in.includes(row.id)) {
            return false;
          }
          return true;
        }),
      findUnique: async ({ where }: { where: { id: string } }) => products.get(where.id) ?? null,
      findFirst: async ({ where }: { where?: { gymId?: string; skuKey?: string } } = {}) =>
        [...products.values()].find(
          (row) =>
            (!where?.gymId || row.gymId === where.gymId) &&
            (!where?.skuKey || (row as { skuKey?: string }).skuKey === where.skuKey),
        ) ?? null,
      create: async ({
        data,
      }: {
        data: { gymId: string; categoryId: string; name: string; status: 'draft' };
      }) => {
        const now = new Date();
        const row = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
        products.set(row.id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { name?: string; categoryId?: string; status?: 'published' };
      }) => {
        const row = products.get(where.id);
        if (!row) {
          throw new Error('missing product');
        }
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
    marketplaceReservation: {
      findMany: async ({
        where,
      }: {
        where?: { gymId?: string; productId?: string; status?: string | { in?: string[]; notIn?: string[] } };
      } = {}) =>
        [...reservations.values()].filter((row) => {
          if (where?.gymId && row.gymId !== where.gymId) {
            return false;
          }
          if (where?.productId && row.productId !== where.productId) {
            return false;
          }
          if (typeof where?.status === 'string' && row.status !== where.status) {
            return false;
          }
          if (where?.status && typeof where.status === 'object' && where.status.in && !where.status.in.includes(row.status)) {
            return false;
          }
          if (where?.status && typeof where.status === 'object' && where.status.notIn?.includes(row.status)) {
            return false;
          }
          return true;
        }),
      findUnique: async ({ where }: { where: { id: string } }) =>
        reservations.get(where.id) ?? null,
      create: async ({
        data,
      }: {
        data: { gymId: string; productId: string; status: 'reserved' };
      }) => {
        const now = new Date();
        const row = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
        reservations.set(row.id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status: 'paid' | 'fulfilled' | 'cancelled' };
      }) => {
        const row = reservations.get(where.id);
        if (!row) {
          throw new Error('missing reservation');
        }
        row.status = data.status;
        row.updatedAt = new Date();
        return row;
      },
    },
    marketplaceChange: {
      create: async ({
        data,
      }: {
        data: { actorUserId: string; gymId: string | null; action: string; reason: string };
      }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        changes.push(row);
        return row;
      },
      findMany: async ({
        where,
      }: {
        where?: { gymId?: string };
      } = {}) =>
        changes
          .filter((row) => !where?.gymId || row.gymId === where.gymId)
          .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
          .map((row) => ({
            ...row,
            actor: { email: users.get(row.actorUserId)?.email ?? null },
          })),
    },
    userAccount: {
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
    },
    $transaction: async <T>(callback: (tx: never) => Promise<T>) => callback(db as never),
    reset() {
      gyms.clear();
      gates.clear();
      categories.clear();
      products.clear();
      reservations.clear();
      members.clear();
      branches.clear();
      branchStocks.length = 0;
      movements.length = 0;
      changes.length = 0;
      subscriptions.length = 0;
      addonRows.length = 0;
      seller = null;
      reconciliations.length = 0;
      users.clear();
      setting = null;
    },
  };
  return db;
}
