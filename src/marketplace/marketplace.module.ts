import { Module } from '@nestjs/common';
import { MarketplaceAddonService } from './add-ons/marketplace-addon.service.js';
import { MarketplaceAdminController } from './marketplace-admin.controller.js';
import { MarketplaceOwnerController } from './marketplace-owner.controller.js';
import { MarketplaceInventoryService } from './inventory/marketplace-inventory.service.js';
import { MarketplacePaymentService } from './payments/marketplace-payment.service.js';
import { MarketplacePickupService } from './reservations/marketplace-pickup.service.js';
import { MarketplaceSupportService } from './support/marketplace-support.service.js';
import { MarketplaceActivityService } from './reporting/marketplace-activity.service.js';
import { MarketplaceReportService } from './reporting/marketplace-report.service.js';
import { MarketplaceCatalogSeedService } from './catalog/marketplace-catalog-seed.service.js';
import { MarketplaceCatalogService } from './catalog/marketplace-catalog.service.js';
import { MarketplaceSellerController } from './sellers/marketplace-seller.controller.js';
import { MarketplaceSellerService } from './sellers/marketplace-seller.service.js';
import { MarketplaceSupportController } from './support/marketplace-support.controller.js';
import { MarketplaceService } from './marketplace.service.js';

@Module({
  controllers: [MarketplaceAdminController, MarketplaceOwnerController, MarketplaceSellerController, MarketplaceSupportController],
  providers: [
    MarketplaceService,
    MarketplaceAddonService,
    MarketplaceSellerService,
    MarketplaceCatalogService,
    MarketplaceCatalogSeedService,
    MarketplaceInventoryService,
    MarketplacePaymentService,
    MarketplacePickupService,
    MarketplaceSupportService,
    MarketplaceActivityService,
    MarketplaceReportService,
  ],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
