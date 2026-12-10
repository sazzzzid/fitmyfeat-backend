import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../shared/http/authenticated-user.interface.js';
import {
  CreateMarketplaceReservationDto,
  MarketplaceAddonIntervalDto,
  MarketplaceProductDto,
  MarketplaceBalanceAdjustmentDto,
  MarketplaceBalancePaymentDto,
  MarketplacePaymentNoteDto,
  MarketplacePickupHandoverDto,
  MarketplaceReservationActionDto,
  MarketplaceStockDto,
  PayMarketplaceReservationDto,
} from './dto/marketplace.dto.js';
import { MarketplaceAddonService } from './add-ons/marketplace-addon.service.js';
import { MarketplaceCatalogService } from './catalog/marketplace-catalog.service.js';
import { MarketplaceInventoryService } from './inventory/marketplace-inventory.service.js';
import { MarketplacePaymentService } from './payments/marketplace-payment.service.js';
import { MarketplacePickupService } from './reservations/marketplace-pickup.service.js';
import { MarketplaceReportService } from './reporting/marketplace-report.service.js';
import { MarketplaceService } from './marketplace.service.js';

@Controller('gym-marketplace')
@RequirePermission('manage_gym_marketplace')
export class MarketplaceOwnerController {
  constructor(
    private readonly marketplace: MarketplaceService,
    private readonly addons: MarketplaceAddonService,
    private readonly catalog: MarketplaceCatalogService,
    private readonly inventory: MarketplaceInventoryService,
    private readonly payments: MarketplacePaymentService,
    private readonly pickups: MarketplacePickupService,
    private readonly reportService: MarketplaceReportService,
  ) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) {
    return this.marketplace.ownerView(user.id);
  }

  @Get('reports')
  report(@CurrentUser() user: AuthenticatedUser) {
    return this.reportService.ownerReport(user.id);
  }

  @Get('audit')
  audit(@CurrentUser() user: AuthenticatedUser) {
    return this.reportService.ownerAudit(user.id);
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthenticatedUser) {
    return this.reportService.ownerNotifications(user.id);
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(200)
  readNotification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId') notificationId: string,
  ) {
    return this.reportService.readOwner(user.id, notificationId);
  }

  @Get('addon')
  addon(@CurrentUser() user: AuthenticatedUser) {
    return this.addons.ownerAddon(user.id);
  }

  @Post('addon/request')
  @HttpCode(201)
  requestAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MarketplaceAddonIntervalDto,
  ) {
    return this.addons.request(user.id, body);
  }

  @Post('addon/trial')
  @HttpCode(200)
  startTrial(@CurrentUser() user: AuthenticatedUser) {
    return this.addons.startTrial(user.id, null, {}, true);
  }

  @Get('categories')
  categories(@CurrentUser() user: AuthenticatedUser) {
    return this.marketplace.ownerCategories(user.id);
  }

  @Get('products')
  products(@CurrentUser() user: AuthenticatedUser) {
    return this.marketplace.ownerProducts(user.id);
  }

  @Post('products')
  @HttpCode(201)
  createProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MarketplaceProductDto,
  ) {
    return this.marketplace.createProduct(user.id, body);
  }

  @Patch('products/:productId')
  @HttpCode(200)
  updateProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceProductDto,
  ) {
    return this.marketplace.updateProduct(user.id, productId, body);
  }

  @Post('products/:productId/publish')
  @HttpCode(200)
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
  ) {
    return this.marketplace.publishProduct(user.id, productId);
  }

  @Post('products/:productId/pause')
  @HttpCode(200)
  pause(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.marketplace.pauseProduct(user.id, productId);
  }

  @Post('products/:productId/resume')
  @HttpCode(200)
  resume(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.marketplace.resumeProduct(user.id, productId);
  }

  @Post('products/:productId/archive')
  @HttpCode(200)
  archive(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.marketplace.archiveProduct(user.id, productId);
  }

  @Get('inventory')
  inventorySummary(@CurrentUser() user: AuthenticatedUser) {
    return this.inventory.summary(user.id);
  }

  @Get('inventory/movements')
  movements(@CurrentUser() user: AuthenticatedUser, @Query('productId') productId?: string) {
    return this.inventory.movements(user.id, productId);
  }

  @Post('inventory/adjustments')
  @HttpCode(200)
  adjust(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceStockDto) {
    return this.inventory.adjust(user.id, body);
  }

  @Put('products/:productId/branches/:branchId/stock')
  @HttpCode(200)
  branchStock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Param('branchId') branchId: string,
    @Body() body: MarketplaceStockDto,
  ) {
    return this.inventory.setBranchStock(user.id, productId, branchId, body);
  }

  @Post('products/:productId/images')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('image'))
  addImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @UploadedFile() file: { buffer: Buffer; mimetype: string; size: number } | undefined,
  ) {
    return this.catalog.addImage(user.id, productId, file);
  }

  @Delete('products/:productId/images/:imageId')
  @HttpCode(200)
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Param('imageId') imageId: string,
  ) {
    return this.catalog.removeImage(user.id, productId, imageId);
  }

  @Get('reservations')
  reservations(@CurrentUser() user: AuthenticatedUser) {
    return this.marketplace.ownerReservations(user.id);
  }

  @Post('reservations/quote')
  @HttpCode(200)
  quoteReservation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateMarketplaceReservationDto,
  ) {
    return this.marketplace.quoteReservation(user.id, body);
  }

  @Post('reservations')
  @HttpCode(201)
  createReservation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateMarketplaceReservationDto,
  ) {
    return this.marketplace.createReservation(user.id, body);
  }

  @Get('reservations/:reservationId')
  reservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.marketplace.reservation(user.id, reservationId);
  }

  @Post('reservations/:reservationId/pay')
  @HttpCode(200)
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: PayMarketplaceReservationDto,
  ) {
    return this.payments.approvePayment(user.id, reservationId, body);
  }

  @Get('payment-verifications')
  paymentVerifications(@CurrentUser() user: AuthenticatedUser) {
    return this.payments.queue(user.id);
  }

  @Get('reservations/:reservationId/verification')
  paymentVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.payments.detail(user.id, reservationId);
  }

  @Post('reservations/:reservationId/payment-notes')
  @HttpCode(201)
  paymentNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplacePaymentNoteDto,
  ) {
    return this.payments.addNote(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/verify')
  @HttpCode(200)
  verifyPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: PayMarketplaceReservationDto,
  ) {
    return this.payments.approvePayment(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/reject')
  @HttpCode(200)
  rejectPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplaceReservationActionDto,
  ) {
    return this.payments.rejectPayment(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/reconciliation')
  @HttpCode(200)
  reconcile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplaceReservationActionDto,
  ) {
    return this.payments.correctPayment(user.id, reservationId, body);
  }

  @Get('pickups')
  listPickups(@CurrentUser() user: AuthenticatedUser, @Query('view') view?: string) {
    return this.pickups.list(user.id, view);
  }

  @Get('pickups/search')
  searchPickups(
    @CurrentUser() user: AuthenticatedUser,
    @Query('reservationNumber') reservationNumber?: string,
    @Query('member') member?: string,
  ) {
    return this.pickups.search(user.id, reservationNumber, member);
  }

  @Get('reservations/:reservationId/counter')
  counter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.pickups.counter(user.id, reservationId);
  }

  @Post('reservations/:reservationId/balance-payments')
  @HttpCode(201)
  balancePayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplaceBalancePaymentDto,
  ) {
    return this.pickups.recordBalance(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/balance-adjustment')
  @HttpCode(201)
  balanceAdjustment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplaceBalanceAdjustmentDto,
  ) {
    return this.pickups.adjust(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/unready')
  @HttpCode(200)
  unready(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplaceReservationActionDto,
  ) {
    return this.pickups.unready(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/handover')
  @HttpCode(200)
  handover(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplacePickupHandoverDto,
  ) {
    return this.pickups.handover(user.id, reservationId, body);
  }

  @Get('reservations/:reservationId/receipt')
  receipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.pickups.receipt(user.id, reservationId);
  }

  @Post('reservations/:reservationId/ready')
  @HttpCode(200)
  ready(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.marketplace.markReady(user.id, reservationId);
  }

  @Post('reservations/:reservationId/fulfil')
  @HttpCode(200)
  fulfil(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplacePickupHandoverDto,
  ) {
    return this.pickups.handover(user.id, reservationId, body);
  }

  @Post('reservations/:reservationId/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.marketplace.cancelReservation(user.id, reservationId);
  }
}
