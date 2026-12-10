import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { CurrentUser } from '../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../shared/http/authenticated-user.interface.js';
import {
  MarketplaceAddonCatalogDto,
  MarketplaceAddonExpiryDto,
  MarketplaceAddonIntervalDto,
  MarketplaceCategoryDto,
  MarketplaceReasonDto,
  MarketplaceSupportNoteDto,
  MarketplaceSupportStatusDto,
  UpdateMarketplaceSettingDto,
} from './dto/marketplace.dto.js';
import { MarketplaceAddonService } from './add-ons/marketplace-addon.service.js';
import { MarketplaceCatalogService } from './catalog/marketplace-catalog.service.js';
import { MarketplacePaymentService } from './payments/marketplace-payment.service.js';
import { MarketplaceSupportService } from './support/marketplace-support.service.js';
import { MarketplaceReportService } from './reporting/marketplace-report.service.js';
import { MarketplaceService } from './marketplace.service.js';

@Controller('marketplace')
@RequirePermission('manage_marketplace')
export class MarketplaceAdminController {
  constructor(
    private readonly marketplace: MarketplaceService,
    private readonly addons: MarketplaceAddonService,
    private readonly catalog: MarketplaceCatalogService,
    private readonly payments: MarketplacePaymentService,
    private readonly support: MarketplaceSupportService,
    private readonly reportService: MarketplaceReportService,
  ) {}

  @Get('reports')
  marketplaceReport() {
    return this.reportService.adminReport();
  }

  @Get('audit')
  audit() {
    return this.reportService.adminAudit();
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthenticatedUser) {
    return this.reportService.adminNotifications(user.id);
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(200)
  readNotification(@Param('notificationId') notificationId: string) {
    return this.reportService.readAdmin(notificationId);
  }

  @Get('settings')
  settings() {
    return this.marketplace.settings();
  }

  @Put('settings')
  @HttpCode(200)
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateMarketplaceSettingDto,
  ) {
    return this.marketplace.updateSettings(user.id, body);
  }

  @Get('gyms')
  gyms() {
    return this.marketplace.listGyms();
  }

  @Get('gyms/:gymId')
  gym(@Param('gymId') gymId: string) {
    return this.marketplace.getGym(gymId);
  }

  @Post('gyms/:gymId/enable')
  @HttpCode(200)
  enable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.enableGym(user.id, gymId, body);
  }

  @Post('gyms/:gymId/disable')
  @HttpCode(200)
  disable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.disableGym(user.id, gymId, body);
  }

  @Post('gyms/:gymId/grant-products')
  @HttpCode(200)
  grant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.grantProducts(user.id, gymId, body);
  }

  @Post('gyms/:gymId/revoke-products')
  @HttpCode(200)
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.revokeProducts(user.id, gymId, body);
  }

  @Post('gyms/:gymId/suspend')
  @HttpCode(200)
  suspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.suspendGym(user.id, gymId, body);
  }

  @Post('gyms/:gymId/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.marketplace.restoreGym(user.id, gymId, body);
  }

  @Get('history')
  history(@Query('gymId') gymId?: string) {
    return this.marketplace.history(gymId);
  }

  @Get('categories')
  categories() {
    return this.marketplace.categories();
  }

  @Post('categories')
  @HttpCode(201)
  createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MarketplaceCategoryDto,
  ) {
    return this.marketplace.createCategory(user.id, body);
  }

  @Patch('categories/:categoryId')
  @HttpCode(200)
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('categoryId') categoryId: string,
    @Body() body: MarketplaceCategoryDto,
  ) {
    return this.marketplace.updateCategory(user.id, categoryId, body);
  }

  @Get('addon')
  addon() {
    return this.addons.getCatalog();
  }

  @Post('addon')
  @HttpCode(201)
  createAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MarketplaceAddonCatalogDto,
  ) {
    return this.addons.createCatalog(user.id, body);
  }

  @Patch('addon')
  @HttpCode(200)
  updateAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MarketplaceAddonCatalogDto,
  ) {
    return this.addons.updateCatalog(user.id, body);
  }

  @Get('gyms/:gymId/addon')
  gymAddon(@Param('gymId') gymId: string) {
    return this.addons.gymAddon(gymId);
  }

  @Get('gyms/:gymId/addon/history')
  addonHistory(@Param('gymId') gymId: string) {
    return this.addons.history(gymId);
  }

  @Post('gyms/:gymId/addon/assign')
  @HttpCode(200)
  assignAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceAddonIntervalDto,
  ) {
    return this.addons.assign(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/renew')
  @HttpCode(200)
  renewAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.renew(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/suspend')
  @HttpCode(200)
  suspendAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.suspend(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/reactivate')
  @HttpCode(200)
  reactivateAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.reactivate(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/mark-paid')
  @HttpCode(200)
  markAddonPaid(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.markPaid(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/revoke')
  @HttpCode(200)
  revokeAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.revoke(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/complimentary')
  @HttpCode(200)
  complimentaryAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceAddonExpiryDto,
  ) {
    return this.addons.complimentary(user.id, gymId, body);
  }

  @Post('gyms/:gymId/addon/trial')
  @HttpCode(200)
  trialAddon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('gymId') gymId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.addons.startTrial(user.id, gymId, body, false);
  }

  @Get('products')
  products(@Query('status') status?: string) {
    return this.catalog.list(status);
  }

  @Post('products/:productId/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.approve(user.id, productId, body);
  }

  @Post('products/:productId/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.reject(user.id, productId, body);
  }

  @Post('products/:productId/suspend')
  @HttpCode(200)
  suspendProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.suspend(user.id, productId, body);
  }

  @Post('products/:productId/reinstate')
  @HttpCode(200)
  reinstate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.reinstate(user.id, productId, body);
  }

  @Get('product-policies')
  policies() {
    return this.catalog.policies();
  }

  @Post('product-policies')
  @HttpCode(201)
  createPolicy(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceReasonDto) {
    return this.catalog.createPolicy(user.id, body);
  }

  @Patch('product-policies/:policyId')
  @HttpCode(200)
  updatePolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('policyId') policyId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.updatePolicy(user.id, policyId, body);
  }

  @Get('product-reports')
  reports() {
    return this.catalog.reports();
  }

  @Post('products/:productId/reports')
  @HttpCode(201)
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.report(user.id, productId, body);
  }

  @Post('products/:productId/document-requests')
  @HttpCode(201)
  requestDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() body: MarketplaceReasonDto,
  ) {
    return this.catalog.requestDocument(user.id, productId, body);
  }

  @Get('payment-verifications')
  paymentVerifications(@CurrentUser() user: AuthenticatedUser) {
    return this.payments.adminQueue(user.id);
  }

  @Get('reservations/:reservationId/verification')
  paymentVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.payments.adminDetail(user.id, reservationId);
  }

  @Get('payment-proofs/:proofId')
  async paymentProof(@CurrentUser() user: AuthenticatedUser, @Param('proofId') proofId: string) {
    const file = await this.payments.adminProofFile(user.id, proofId);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Get('complaints')
  complaints() {
    return this.support.adminComplaints();
  }

  @Post('complaints/:complaintId/status')
  @HttpCode(200)
  complaintStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId') complaintId: string,
    @Body() body: MarketplaceSupportStatusDto,
  ) {
    return this.support.setComplaintStatus(user.id, complaintId, body);
  }

  @Post('complaints/:complaintId/notes')
  @HttpCode(201)
  complaintNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId') complaintId: string,
    @Body() body: MarketplaceSupportNoteDto,
  ) {
    return this.support.addComplaintNote(user.id, complaintId, body, false);
  }
}
