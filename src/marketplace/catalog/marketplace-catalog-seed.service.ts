import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { seedMarketplaceCatalog } from './marketplace-catalog-seed.js';

@Injectable()
export class MarketplaceCatalogSeedService implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    await seedMarketplaceCatalog(this.prisma);
  }
}
