import { Allow } from 'class-validator';

export class MarketplaceReasonDto {
  @Allow()
  reason?: unknown;
}

export class UpdateMarketplaceSettingDto extends MarketplaceReasonDto {
  @Allow()
  enabled?: unknown;

  @Allow()
  advancePercent?: unknown;
}

export class MarketplaceCategoryDto {
  @Allow()
  name?: unknown;

  @Allow()
  isActive?: unknown;

  @Allow()
  requiresApproval?: unknown;

  @Allow()
  restricted?: unknown;
}

export class MarketplaceProductDto {
  @Allow()
  name?: unknown;

  @Allow()
  categoryId?: unknown;

  @Allow()
  sku?: unknown;

  @Allow()
  brand?: unknown;

  @Allow()
  description?: unknown;

  @Allow()
  regularPricePaise?: unknown;

  @Allow()
  sellingPricePaise?: unknown;

  @Allow()
  nonDiscounted?: unknown;

  @Allow()
  quantity?: unknown;

  @Allow()
  availability?: unknown;

  @Allow()
  pickupLocation?: unknown;

  @Allow()
  variants?: unknown;

  @Allow()
  foodCompliance?: unknown;

  @Allow()
  manufacturer?: unknown;

  @Allow()
  batchNumber?: unknown;

  @Allow()
  fssaiLicense?: unknown;

  @Allow()
  expiryOn?: unknown;
}

export class CreateMarketplaceReservationDto {
  @Allow()
  productId?: unknown;

  @Allow()
  memberId?: unknown;

  @Allow()
  branchId?: unknown;

  @Allow()
  quantity?: unknown;

  @Allow()
  paymentMethod?: unknown;

  @Allow()
  confirmTerms?: unknown;

  @Allow()
  idempotencyKey?: unknown;

  @Allow()
  variant?: unknown;
}

export class PayMarketplaceReservationDto {
  @Allow()
  paidToUpi?: unknown;

  @Allow()
  bankStatus?: unknown;
}

export class MarketplacePaymentSubmissionDto {
  @Allow()
  amountPaise?: unknown;

  @Allow()
  utr?: unknown;

  @Allow()
  paidAt?: unknown;

  @Allow()
  payerUpi?: unknown;

  @Allow()
  paidToUpi?: unknown;

  @Allow()
  comment?: unknown;

  @Allow()
  idempotencyKey?: unknown;
}

export class MarketplacePaymentNoteDto {
  @Allow()
  note?: unknown;
}

export class MarketplaceBalancePaymentDto {
  @Allow()
  amountPaise?: unknown;

  @Allow()
  method?: unknown;

  @Allow()
  note?: unknown;

  @Allow()
  idempotencyKey?: unknown;
}

export class MarketplaceBalanceAdjustmentDto {
  @Allow()
  adjustmentPaise?: unknown;

  @Allow()
  reason?: unknown;
}

export class MarketplacePickupHandoverDto {
  @Allow()
  confirm?: unknown;

  @Allow()
  memberConfirmed?: unknown;

  @Allow()
  collectorName?: unknown;

  @Allow()
  idempotencyKey?: unknown;
}

export class MarketplaceProductRequestDto {
  @Allow()
  memberId?: unknown;

  @Allow()
  productName?: unknown;

  @Allow()
  brand?: unknown;

  @Allow()
  description?: unknown;

  @Allow()
  categoryLabel?: unknown;

  @Allow()
  variantLabel?: unknown;

  @Allow()
  quantity?: unknown;

  @Allow()
  budgetPaise?: unknown;

  @Allow()
  note?: unknown;
}

export class MarketplaceSupportStatusDto {
  @Allow()
  status?: unknown;

  @Allow()
  reason?: unknown;

  @Allow()
  duplicateOfId?: unknown;

  @Allow()
  resolution?: unknown;

  @Allow()
  confirmTransfer?: unknown;

  @Allow()
  amountPaise?: unknown;

  @Allow()
  method?: unknown;

  @Allow()
  transactionReference?: unknown;

  @Allow()
  refundedAt?: unknown;

  @Allow()
  note?: unknown;
}

export class MarketplaceSupportNoteDto {
  @Allow()
  note?: unknown;
}

export class MarketplaceLinkProductDto {
  @Allow()
  productId?: unknown;
}

export class MarketplaceCancellationDto {
  @Allow()
  reservationId?: unknown;

  @Allow()
  reason?: unknown;

  @Allow()
  note?: unknown;
}

export class MarketplaceComplaintDto {
  @Allow()
  memberId?: unknown;

  @Allow()
  reservationId?: unknown;

  @Allow()
  category?: unknown;

  @Allow()
  description?: unknown;
}

export class MarketplaceReservationActionDto {
  @Allow()
  reason?: unknown;

  @Allow()
  paidToUpi?: unknown;
}

export class MarketplaceStockDto {
  @Allow()
  action?: unknown;

  @Allow()
  productId?: unknown;

  @Allow()
  branchId?: unknown;

  @Allow()
  quantity?: unknown;

  @Allow()
  quantityDelta?: unknown;

  @Allow()
  reason?: unknown;

  @Allow()
  idempotencyKey?: unknown;

  @Allow()
  stockOnHand?: unknown;

  @Allow()
  availability?: unknown;
}

export class MarketplaceSellerProfileDto {
  @Allow()
  sellerDisplayName?: unknown;

  @Allow()
  businessName?: unknown;

  @Allow()
  contactNumber?: unknown;

  @Allow()
  address?: unknown;

  @Allow()
  upiId?: unknown;

  @Allow()
  beneficiaryName?: unknown;

  @Allow()
  paymentInstruction?: unknown;

  @Allow()
  pickupLocation?: unknown;

  @Allow()
  pickupTiming?: unknown;

  @Allow()
  returnPolicy?: unknown;

  @Allow()
  grievanceContact?: unknown;

  @Allow()
  fssaiLicense?: unknown;

  @Allow()
  authorize?: unknown;
}

export class MarketplaceSellerTestDto {
  @Allow()
  confirmScan?: unknown;

  @Allow()
  confirmQrMismatch?: unknown;

  @Allow()
  authorize?: unknown;
}

export class MarketplaceAddonCatalogDto extends MarketplaceReasonDto {
  @Allow()
  monthlyPricePaise?: unknown;

  @Allow()
  quarterlyPricePaise?: unknown;

  @Allow()
  yearlyPricePaise?: unknown;

  @Allow()
  trialDays?: unknown;

  @Allow()
  isActive?: unknown;
}

export class MarketplaceAddonIntervalDto extends MarketplaceReasonDto {
  @Allow()
  billingInterval?: unknown;
}

export class MarketplaceAddonExpiryDto extends MarketplaceReasonDto {
  @Allow()
  expiresAt?: unknown;
}
