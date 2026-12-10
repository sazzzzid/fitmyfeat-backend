import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { RequirePermission } from '../../app/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import {
  MarketplaceCancellationDto,
  MarketplaceComplaintDto,
  MarketplaceLinkProductDto,
  MarketplaceProductDto,
  MarketplaceProductRequestDto,
  MarketplaceSupportNoteDto,
  MarketplaceSupportStatusDto,
} from '../dto/marketplace.dto.js';
import type { SellerImageFile } from '../sellers/marketplace-seller-files.js';
import { MarketplaceSupportService } from './marketplace-support.service.js';

@Controller('gym-marketplace')
@RequirePermission('manage_gym_marketplace')
export class MarketplaceSupportController {
  constructor(private readonly support: MarketplaceSupportService) {}

  @Get('product-requests')
  requests(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
    @Query('member') member?: string,
  ) {
    return this.support.listRequests(user.id, status, member);
  }

  @Post('product-requests')
  @HttpCode(201)
  createRequest(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceProductRequestDto) {
    return this.support.createRequest(user.id, body);
  }

  @Get('product-requests/:requestId')
  request(@CurrentUser() user: AuthenticatedUser, @Param('requestId') requestId: string) {
    return this.support.request(user.id, requestId);
  }

  @Post('product-requests/:requestId/status')
  @HttpCode(200)
  requestStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() body: MarketplaceSupportStatusDto,
  ) {
    return this.support.setRequestStatus(user.id, requestId, body);
  }

  @Post('product-requests/:requestId/notes')
  @HttpCode(201)
  requestNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() body: MarketplaceSupportNoteDto,
  ) {
    return this.support.addRequestNote(user.id, requestId, body);
  }

  @Post('product-requests/:requestId/flag')
  @HttpCode(200)
  flag(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() body: MarketplaceSupportStatusDto,
  ) {
    return this.support.flagRequest(user.id, requestId, body);
  }

  @Post('product-requests/:requestId/images')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('image'))
  requestImageUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @UploadedFile() file: SellerImageFile | undefined,
  ) {
    return this.support.addRequestImage(user.id, requestId, file);
  }

  @Get('product-requests/:requestId/images/:imageId')
  async requestImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Param('imageId') imageId: string,
  ) {
    const file = await this.support.requestImage(user.id, requestId, imageId);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Post('product-requests/:requestId/link-product')
  @HttpCode(200)
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() body: MarketplaceLinkProductDto,
  ) {
    return this.support.linkProduct(user.id, requestId, body);
  }

  @Post('product-requests/:requestId/product')
  @HttpCode(201)
  createProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() body: MarketplaceProductDto,
  ) {
    return this.support.createProductFromRequest(user.id, requestId, body);
  }

  @Get('cancellations')
  cancellations(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: string) {
    return this.support.listCancellations(user.id, status);
  }

  @Post('cancellations')
  @HttpCode(201)
  createCancellation(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceCancellationDto) {
    return this.support.createCancellation(user.id, body);
  }

  @Post('cancellations/:cancellationId/status')
  @HttpCode(200)
  cancellationStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cancellationId') cancellationId: string,
    @Body() body: MarketplaceSupportStatusDto,
  ) {
    return this.support.setCancellationStatus(user.id, cancellationId, body);
  }

  @Post('cancellations/:cancellationId/refund')
  @HttpCode(200)
  refundStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cancellationId') cancellationId: string,
    @Body() body: MarketplaceSupportStatusDto,
  ) {
    return this.support.setRefundStatus(user.id, cancellationId, body);
  }

  @Post('cancellations/:cancellationId/refund-screenshot')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('screenshot'))
  refundScreenshot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cancellationId') cancellationId: string,
    @UploadedFile() file: SellerImageFile | undefined,
  ) {
    return this.support.addRefundImage(user.id, cancellationId, file);
  }

  @Get('complaints')
  complaints(@CurrentUser() user: AuthenticatedUser) {
    return this.support.listComplaints(user.id);
  }

  @Post('complaints')
  @HttpCode(201)
  createComplaint(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketplaceComplaintDto) {
    return this.support.createComplaint(user.id, body);
  }

  @Post('complaints/:complaintId/notes')
  @HttpCode(201)
  complaintNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId') complaintId: string,
    @Body() body: MarketplaceSupportNoteDto,
  ) {
    return this.support.addComplaintNote(user.id, complaintId, body, true);
  }

  @Post('complaints/:complaintId/images')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('image'))
  complaintImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId') complaintId: string,
    @UploadedFile() file: SellerImageFile | undefined,
  ) {
    return this.support.addComplaintImage(user.id, complaintId, file);
  }
}
