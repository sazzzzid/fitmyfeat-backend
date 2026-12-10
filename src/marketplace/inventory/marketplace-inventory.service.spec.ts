import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceInventoryService } from './marketplace-inventory.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const PRODUCT = '88888888-8888-4888-8888-888888888888';
const BRANCH_A = '13131313-1313-4313-8313-131313131313';
const BRANCH_B = '14141414-1414-4414-8414-141414141414';

describe('MarketplaceInventoryService', () => {
  const db = fakeInventory();
  const service = new MarketplaceInventoryService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.products.set(PRODUCT, { id: PRODUCT, gymId: GYM, quantity: 5 });
    db.branchStocks.push(
      { productId: PRODUCT, branchId: BRANCH_A, stockOnHand: 3, availability: true },
      { productId: PRODUCT, branchId: BRANCH_B, stockOnHand: 2, availability: true },
    );
  });

  it('refuses a product-level adjustment once stock is kept per branch', async () => {
    await expect(
      service.adjust(OWNER, {
        action: 'purchase',
        productId: PRODUCT,
        quantity: 4,
        reason: 'New delivery',
        idempotencyKey: 'purchase-0001',
      }),
    ).rejects.toThrow('Stock for this product is set per branch');
    expect(db.products.get(PRODUCT)?.quantity).toBe(5);
    expect(db.movements).toHaveLength(0);
  });

  it('adjusts one branch and keeps the product total equal to the branch sum', async () => {
    await service.adjust(OWNER, {
      action: 'purchase',
      productId: PRODUCT,
      branchId: BRANCH_B,
      quantity: 4,
      reason: 'New delivery',
      idempotencyKey: 'purchase-0002',
    });
    expect(db.branchStocks.find((row) => row.branchId === BRANCH_B)?.stockOnHand).toBe(6);
    expect(db.products.get(PRODUCT)?.quantity).toBe(9);
  });

  it('does not let a branch change take the product total below reserved units', async () => {
    db.reservations.push({
      productId: PRODUCT,
      branchId: null,
      status: 'payment_verified',
      quantity: 4,
    });
    await expect(
      service.setBranchStock(OWNER, PRODUCT, BRANCH_A, {
        stockOnHand: 1,
        reason: 'Count correction',
        idempotencyKey: 'branch-set-01',
      }),
    ).rejects.toThrow('Stock cannot fall below reserved quantity');
    expect(db.branchStocks.find((row) => row.branchId === BRANCH_A)?.stockOnHand).toBe(3);
    expect(db.products.get(PRODUCT)?.quantity).toBe(5);
  });

  it('sets one branch and recomputes the product total', async () => {
    await service.setBranchStock(OWNER, PRODUCT, BRANCH_A, {
      stockOnHand: 4,
      reason: 'Count correction',
      idempotencyKey: 'branch-set-02',
    });
    expect(db.products.get(PRODUCT)?.quantity).toBe(6);
    expect(db.movements).toEqual([
      expect.objectContaining({ branchId: BRANCH_A, quantityBefore: 3, quantityAfter: 4 }),
    ]);
  });
});

function fakeInventory() {
  const products = new Map<string, { id: string; gymId: string; quantity: number }>();
  const branchStocks: Array<{ productId: string; branchId: string; stockOnHand: number; availability: boolean }> = [];
  const reservations: Array<{ productId: string; branchId: string | null; status: string; quantity: number }> = [];
  const movements: Array<Record<string, unknown>> = [];
  const findBranch = (key: { productId: string; branchId: string }) =>
    branchStocks.find((row) => row.productId === key.productId && row.branchId === key.branchId);

  const db = {
    products,
    branchStocks,
    reservations,
    movements,
    $queryRaw: async () => [],
    $transaction: async <T>(callback: (tx: never) => Promise<T>) => callback(db as never),
    gym: {
      findUnique: async ({ where }: { where: { ownerId: string } }) =>
        where.ownerId === OWNER ? { id: GYM, ownerId: OWNER } : null,
    },
    gymBranch: {
      findFirst: async ({ where }: { where: { id: string; gymId: string } }) =>
        where.gymId === GYM && (where.id === BRANCH_A || where.id === BRANCH_B) ? { id: where.id, gymId: GYM } : null,
    },
    marketplaceProduct: {
      findUnique: async ({ where }: { where: { id: string } }) => products.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { quantity: number } }) => {
        const row = products.get(where.id);
        if (!row) throw new Error('missing product');
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceReservation: {
      findMany: async ({ where }: { where: { productId: string } }) =>
        reservations.filter((row) => row.productId === where.productId),
    },
    marketplaceBranchStock: {
      findMany: async ({ where }: { where: { productId: string } }) =>
        branchStocks.filter((row) => row.productId === where.productId).map((row) => ({ ...row })),
      findUnique: async ({ where }: { where: { productId_branchId: { productId: string; branchId: string } } }) =>
        findBranch(where.productId_branchId) ?? null,
      update: async ({ where, data }: { where: { productId_branchId: { productId: string; branchId: string } }; data: { stockOnHand: number } }) => {
        const row = findBranch(where.productId_branchId);
        if (!row) throw new Error('missing branch stock');
        Object.assign(row, data);
        return row;
      },
      upsert: async ({ where, create, update }: {
        where: { productId_branchId: { productId: string; branchId: string } };
        create: { productId: string; branchId: string; stockOnHand: number; availability: boolean };
        update: { stockOnHand: number; availability: boolean };
      }) => {
        const row = findBranch(where.productId_branchId);
        if (row) {
          Object.assign(row, update);
          return row;
        }
        branchStocks.push(create);
        return create;
      },
    },
    marketplaceStockMovement: {
      findUnique: async ({ where }: { where: { gymId_idempotencyKey: { idempotencyKey: string } } }) =>
        movements.find((row) => row.idempotencyKey === where.gymId_idempotencyKey.idempotencyKey) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        movements.push(row);
        return row;
      },
    },
    reset() {
      products.clear();
      branchStocks.length = 0;
      reservations.length = 0;
      movements.length = 0;
    },
  };
  return db;
}
