import { Module } from '@nestjs/common';
import { MarketplaceAddonService } from './marketplace-addon.service.js';
import { MarketplaceAdminController } from './marketplace-admin.controller.js';
import { MarketplaceOwnerController } from './marketplace-owner.controller.js';
import { MarketplaceInventoryService } from './marketplace-inventory.service.js';
import { MarketplacePaymentService } from './marketplace-payment.service.js';
import { MarketplacePickupService } from './marketplace-pickup.service.js';
import { MarketplaceSupportService } from './marketplace-support.service.js';
import { MarketplaceActivityService } from './marketplace-activity.service.js';
import { MarketplaceReportService } from './marketplace-report.service.js';
import { MarketplaceCatalogService } from './marketplace-catalog.service.js';
import { MarketplaceSellerController } from './marketplace-seller.controller.js';
import { MarketplaceSellerService } from './marketplace-seller.service.js';
import { MarketplaceSupportController } from './marketplace-support.controller.js';
import { MarketplaceService } from './marketplace.service.js';

@Module({
  controllers: [MarketplaceAdminController, MarketplaceOwnerController, MarketplaceSellerController, MarketplaceSupportController],
  providers: [
    MarketplaceService,
    MarketplaceAddonService,
    MarketplaceSellerService,
    MarketplaceCatalogService,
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
