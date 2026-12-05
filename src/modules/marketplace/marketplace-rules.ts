import { BadRequestException } from '@nestjs/common';

export const MARKETPLACE_VALUES_INVALID = 'Marketplace values are not valid';
export const GYM_NOT_FOUND = 'Gym was not found';
export const CATEGORY_NOT_FOUND = 'Marketplace category was not found';
export const CATEGORY_NAME_USED = 'Marketplace category name is already used';
export const CATEGORY_INACTIVE = 'Marketplace category is not allowed';
export const PRODUCT_NOT_FOUND = 'Marketplace product was not found';
export const PRODUCT_NOT_PUBLISHED = 'Marketplace product is not published';
export const PRODUCT_ALREADY_PUBLISHED = 'Product is already published';
export const RESERVATION_NOT_FOUND = 'Marketplace reservation was not found';
export const ACTIVITY_BLOCKED = 'Marketplace activity is not allowed';
export const PRODUCTS_BLOCKED = 'Product management is not allowed';
export const RESERVATION_NOT_PAYABLE = 'Reservation cannot be marked paid';
export const RESERVATION_NOT_FULFILLABLE = 'Reservation cannot be fulfilled';
export const RESERVATION_NOT_CANCELLABLE = 'Reservation cannot be cancelled';

export const PLATFORM_SETTING_ID = 'platform';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return value;
}

export function parseOptionalId(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return parseId(value);
}

export function parseReason(body: object): string {
  const reason = asRecord(body).reason;
  if (typeof reason !== 'string') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const trimmed = reason.trim();
  if (trimmed.length < 1 || trimmed.length > 500) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return trimmed;
}

export function parseEnabled(body: object): { enabled: boolean; reason: string } {
  const record = asRecord(body);
  if (typeof record.enabled !== 'boolean') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return { enabled: record.enabled, reason: parseReason(body) };
}

export function parseCategoryName(body: object): {
  name?: string;
  isActive?: boolean;
  requiresApproval?: boolean;
  restricted?: boolean;
} {
  const record = asRecord(body);
  const name = record.name === undefined ? undefined : parseName(record.name, 80);
  const isActive = record.isActive;
  if (isActive !== undefined && typeof isActive !== 'boolean') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  if (name === undefined && isActive === undefined && record.requiresApproval === undefined && record.restricted === undefined) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const requiresApproval = booleanField(record.requiresApproval);
  const restricted = booleanField(record.restricted);
  return {
    ...(name !== undefined ? { name } : {}),
    ...(isActive !== undefined ? { isActive } : {}),
    ...(requiresApproval !== undefined ? { requiresApproval } : {}),
    ...(restricted !== undefined ? { restricted } : {}),
  };
}

export function parseNewCategory(body: object): string {
  const name = parseCategoryName(body).name;
  if (name === undefined) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return name;
}

export function parseProductWrite(body: object): { name?: string; categoryId?: string } {
  const record = asRecord(body);
  const name = record.name === undefined ? undefined : parseName(record.name, 120);
  const categoryId =
    record.categoryId === undefined ? undefined : parseId(record.categoryId);
  if (name === undefined && categoryId === undefined) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return {
    ...(name !== undefined ? { name } : {}),
    ...(categoryId !== undefined ? { categoryId } : {}),
  };
}

export function parseNewProduct(body: object): { name: string; categoryId: string } {
  const values = parseProductWrite(body);
  if (values.name === undefined || values.categoryId === undefined) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return { name: values.name, categoryId: values.categoryId };
}

export function parseReservationCreate(body: object): string {
  const productId = asRecord(body).productId;
  return parseId(productId);
}

function booleanField(value: unknown): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return value;
}

function parseName(value: unknown, max: number): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return trimmed;
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return body as Record<string, unknown>;
}
