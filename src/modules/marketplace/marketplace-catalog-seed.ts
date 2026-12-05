import { INITIAL_CATEGORIES, INITIAL_POLICIES } from './marketplace-catalog.js';

interface CatalogSeedClient {
  marketplaceCategory?: {
    findUnique: (args: { where: { name: string } }) => Promise<{ id: string } | null>;
    create: (args: { data: { name: string; requiresApproval: boolean } }) => Promise<unknown>;
  };
  marketplaceContentPolicy?: {
    findUnique: (args: { where: { kind_phrase: { kind: string; phrase: string } } }) => Promise<{ id: string } | null>;
    create: (args: { data: { kind: string; phrase: string } }) => Promise<unknown>;
  };
}

export async function seedMarketplaceCatalog(prisma: CatalogSeedClient): Promise<void> {
  if (!prisma.marketplaceCategory?.findUnique || !prisma.marketplaceContentPolicy?.create) {
    return;
  }
  for (const category of INITIAL_CATEGORIES) {
    const existing = await prisma.marketplaceCategory.findUnique({ where: { name: category.name } });
    if (existing) {
      continue;
    }
    await prisma.marketplaceCategory.create({
      data: { name: category.name, requiresApproval: category.requiresApproval },
    });
  }
  for (const policy of INITIAL_POLICIES) {
    const existing = await prisma.marketplaceContentPolicy.findUnique?.({
      where: { kind_phrase: { kind: policy.kind, phrase: policy.phrase } },
    });
    if (existing) {
      continue;
    }
    await prisma.marketplaceContentPolicy.create({ data: { kind: policy.kind, phrase: policy.phrase } });
  }
}
