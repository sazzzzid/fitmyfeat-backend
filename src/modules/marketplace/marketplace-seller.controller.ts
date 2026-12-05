import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { MarketplaceSellerProfileDto, MarketplaceSellerTestDto, MarketplacePaymentSubmissionDto } from './dto/marketplace.dto.js';
import type { SellerImageFile } from './marketplace-seller-files.js';
import { MarketplaceSellerService } from './marketplace-seller.service.js';

@Controller('gym-marketplace')
@RequirePermission('manage_gym_marketplace')
export class MarketplaceSellerController {
  constructor(private readonly seller: MarketplaceSellerService) {}

  @Get('seller-profile')
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.seller.get(user.id);
  }

  @Put('seller-profile')
  @HttpCode(200)
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceSellerProfileDto) {
    return this.seller.save(user.id, body);
  }

  @Post('seller-profile/qr')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('qr'))
  saveQr(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: SellerImageFile | undefined,
    @Body() body: MarketplaceSellerTestDto,
  ) {
    const authorize = body.authorize === true || body.authorize === 'true';
    return this.seller.saveQr(user.id, file, authorize);
  }

  @Post('seller-profile/qr/test')
  @HttpCode(200)
  testQr(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceSellerTestDto) {
    return this.seller.testQr(user.id, body);
  }

  @Post('seller-profile/activate')
  @HttpCode(200)
  activate(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceSellerTestDto) {
    return this.seller.activate(user.id, body);
  }

  @Post('seller-profile/disable')
  @HttpCode(200)
  disable(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceSellerTestDto) {
    return this.seller.disable(user.id, body);
  }

  @Get('seller-profile/qr')
  async qr(@CurrentUser() user: AuthenticatedUser) {
    const file = await this.seller.qrFile(user.id);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Get('reservations/:reservationId/upi-qr')
  async reservationQr(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    const file = await this.seller.reservationQr(user.id, reservationId);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Post('reservations/:reservationId/payment-proof')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('proof'))
  addProof(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
    @Body() body: MarketplacePaymentSubmissionDto,
    @UploadedFile() file: SellerImageFile | undefined,
  ) {
    return this.seller.addProof(user.id, reservationId, body, file);
  }

  @Get('reservations/:reservationId/payment-proofs')
  proofs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reservationId') reservationId: string,
  ) {
    return this.seller.proofs(user.id, reservationId);
  }

  @Get('payment-proofs/:proofId')
  async proof(@CurrentUser() user: AuthenticatedUser, @Param('proofId') proofId: string) {
    const file = await this.seller.proofFile(user.id, proofId);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Get('reconciliations')
  reconciliations(@CurrentUser() user: AuthenticatedUser) {
    return this.seller.reconciliations(user.id);
  }
}
