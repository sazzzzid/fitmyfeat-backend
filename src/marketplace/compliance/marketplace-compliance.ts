import { ConflictException } from '@nestjs/common';

export const FOOD_LISTING_INVALID = 'Food product listing is not valid';
export const FOOD_PRODUCT_EXPIRED = 'Food product is expired';
export const PAYMENT_PROOF_PURPOSE =
  'The screenshot lets the gym compare the claim with its own bank credit. It is not proof that the payment arrived.';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface FoodListing {
  foodCompliance: boolean;
  manufacturer: string | null;
  fssaiLicense: string | null;
  batchNumber: string | null;
  expiryOn: Date | null;
}

export function foodListingIssue(
  product: FoodListing,
  sellerLicense: string | null,
  now: Date,
): 'missing' | 'expired' | null {
  if (!product.foodCompliance) {
    return null;
  }
  const license = product.fssaiLicense || sellerLicense;
  if (!product.manufacturer || !license || !product.batchNumber || !product.expiryOn) {
    return 'missing';
  }
  if (product.expiryOn.getTime() <= now.getTime()) {
    return 'expired';
  }
  return null;
}

export function assertFoodListing(product: FoodListing, sellerLicense: string | null, now: Date): void {
  const issue = foodListingIssue(product, sellerLicense, now);
  if (issue === 'expired') {
    throw new ConflictException(FOOD_PRODUCT_EXPIRED);
  }
  if (issue === 'missing') {
    throw new ConflictException(FOOD_LISTING_INVALID);
  }
}

export function complaintClocks(now: Date): { acknowledgementDueAt: Date; resolutionDueAt: Date } {
  return {
    acknowledgementDueAt: new Date(now.getTime() + 48 * HOUR_MS),
    resolutionDueAt: new Date(now.getTime() + 30 * DAY_MS),
  };
}

export function proofBelongsToGym(proofGymId: string, callerGymId: string): boolean {
  return proofGymId === callerGymId;
}
