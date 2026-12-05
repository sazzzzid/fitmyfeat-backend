import { BadRequestException } from '@nestjs/common';
import { MARKETPLACE_VALUES_INVALID, parseId } from './marketplace-rules.js';

export const PRODUCT_PRICE_INVALID = 'Product price is not valid';
export const PRODUCT_SKU_USED = 'Product SKU is already used';
export const PRODUCT_PROHIBITED = 'Product contains a prohibited claim';
export const PRODUCT_OUT_OF_STOCK = 'Product is out of stock';
export const PRODUCT_NOT_SELLABLE = 'Product cannot receive new reservations';
export const CATEGORY_RESTRICTED = 'Marketplace category is restricted';
export const PRODUCT_AWAITING_REVIEW = 'Product is already awaiting review';
export const PRODUCT_CANNOT_PUBLISH = 'Product cannot be published';
export const IMAGE_LIMIT = 'Product images exceed the upload limit';
export const MAX_PRODUCT_IMAGES = 8;
const MAX_INT = 2_147_483_647;

export interface ProductVariant {
  name: string;
  value: string;
}

export interface CatalogProductInput {
  name: string;
  categoryId: string;
  sku: string;
  skuKey: string;
  regularPricePaise: number;
  sellingPricePaise: number;
  nonDiscounted: boolean;
  quantity: number;
  availability: boolean;
  brand: string | null;
  description: string | null;
  pickupLocation: string | null;
  variants: ProductVariant[];
  foodCompliance: boolean;
  manufacturer: string | null;
  batchNumber: string | null;
  fssaiLicense: string | null;
  expiryOn: Date | null;
}

export type CatalogProductPatch = Partial<CatalogProductInput>;

export function parseCatalogCreate(body: object): CatalogProductInput {
  const patch = parseCatalogPatch(body);
  if (
    patch.name === undefined ||
    patch.categoryId === undefined ||
    patch.sku === undefined ||
    patch.regularPricePaise === undefined ||
    patch.sellingPricePaise === undefined ||
    patch.quantity === undefined
  ) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return {
    name: patch.name,
    categoryId: patch.categoryId,
    sku: patch.sku,
    skuKey: patch.skuKey ?? skuKey(patch.sku),
    regularPricePaise: patch.regularPricePaise,
    sellingPricePaise: patch.sellingPricePaise,
    nonDiscounted: patch.nonDiscounted ?? false,
    quantity: patch.quantity,
    availability: patch.availability ?? true,
    brand: patch.brand ?? null,
    description: patch.description ?? null,
    pickupLocation: patch.pickupLocation ?? null,
    variants: patch.variants ?? [],
    foodCompliance: patch.foodCompliance ?? false,
    manufacturer: patch.manufacturer ?? null,
    batchNumber: patch.batchNumber ?? null,
    fssaiLicense: patch.fssaiLicense ?? null,
    expiryOn: patch.expiryOn ?? null,
  };
}

export function parseCatalogPatch(body: object): CatalogProductPatch {
  const record = asRecord(body);
  const values: CatalogProductPatch = {};
  if (record.name !== undefined) {
    values.name = parseText(record.name, 120);
  }
  if (record.categoryId !== undefined) {
    values.categoryId = parseId(record.categoryId);
  }
  if (record.sku !== undefined) {
    values.sku = parseSku(record.sku);
    values.skuKey = skuKey(values.sku);
  }
  if (record.brand !== undefined) {
    values.brand = record.brand === null ? null : parseText(record.brand, 120);
  }
  if (record.description !== undefined) {
    values.description = record.description === null ? null : parseText(record.description, 2000);
  }
  if (record.pickupLocation !== undefined) {
    values.pickupLocation = record.pickupLocation === null ? null : parseText(record.pickupLocation, 200);
  }
  if (record.regularPricePaise !== undefined) {
    values.regularPricePaise = parsePaise(record.regularPricePaise);
  }
  if (record.sellingPricePaise !== undefined) {
    values.sellingPricePaise = parsePaise(record.sellingPricePaise);
  }
  if (record.nonDiscounted !== undefined) {
    if (typeof record.nonDiscounted !== 'boolean') {
      throw new BadRequestException(PRODUCT_PRICE_INVALID);
    }
    values.nonDiscounted = record.nonDiscounted;
  }
  if (record.quantity !== undefined) {
    values.quantity = parseQuantity(record.quantity);
  }
  if (record.availability !== undefined) {
    if (typeof record.availability !== 'boolean') {
      throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
    }
    values.availability = record.availability;
  }
  if (record.variants !== undefined) {
    values.variants = parseVariants(record.variants);
  }
  if (record.foodCompliance !== undefined) {
    if (typeof record.foodCompliance !== 'boolean') {
      throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
    }
    values.foodCompliance = record.foodCompliance;
  }
  if (record.manufacturer !== undefined) {
    values.manufacturer = record.manufacturer === null ? null : parseText(record.manufacturer, 160);
  }
  if (record.batchNumber !== undefined) {
    values.batchNumber = record.batchNumber === null ? null : parseText(record.batchNumber, 40);
  }
  if (record.fssaiLicense !== undefined) {
    values.fssaiLicense = record.fssaiLicense === null ? null : parseLicense(record.fssaiLicense);
  }
  if (record.expiryOn !== undefined) {
    values.expiryOn = record.expiryOn === null ? null : parseExpiry(record.expiryOn);
  }
  if (Object.keys(values).length === 0) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return values;
}

export function assertPricePair(
  regular: number,
  selling: number,
  nonDiscounted: boolean,
): void {
  if (selling <= 0 || regular <= 0) {
    throw new BadRequestException(PRODUCT_PRICE_INVALID);
  }
  if (nonDiscounted && selling !== regular) {
    throw new BadRequestException(PRODUCT_PRICE_INVALID);
  }
  if (!nonDiscounted && selling > regular) {
    throw new BadRequestException(PRODUCT_PRICE_INVALID);
  }
}

export function findProhibited(parts: Array<string | null | undefined>, phrases: readonly string[]): string | null {
  const haystack = parts.filter((part): part is string => typeof part === 'string').join('\n').toLowerCase();
  for (const phrase of phrases) {
    const needle = phrase.trim().toLowerCase();
    if (needle.length > 0 && haystack.includes(needle)) {
      return phrase;
    }
  }
  return null;
}

export function skuKey(sku: string): string {
  return sku.trim().toLowerCase();
}

export const INITIAL_CATEGORIES = [
  { name: 'Protein and nutrition', requiresApproval: true },
  { name: 'Supplements', requiresApproval: true },
  { name: 'Gym equipment', requiresApproval: false },
  { name: 'Fitness accessories', requiresApproval: false },
  { name: 'Fitness clothing', requiresApproval: false },
  { name: 'Gym merchandise', requiresApproval: false },
  { name: 'Other permitted fitness products', requiresApproval: true },
] as const;

export const INITIAL_POLICIES = [
  { kind: 'claim', phrase: 'cures' },
  { kind: 'claim', phrase: 'miracle' },
  { kind: 'claim', phrase: 'guaranteed weight loss' },
  { kind: 'claim', phrase: 'no side effects' },
] as const;

function parseLicense(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9]{8,20}$/.test(value.trim())) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return value.trim().toUpperCase();
}

function parseExpiry(value: unknown): Date {
  if (typeof value !== 'string') {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const expiry = new Date(value);
  if (Number.isNaN(expiry.getTime())) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return expiry;
}

function parseSku(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value.trim())) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return value.trim();
}

function parsePaise(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_INT) {
    throw new BadRequestException(PRODUCT_PRICE_INVALID);
  }
  return value;
}

function parseQuantity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_INT) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  return value;
}

function parseVariants(value: unknown): ProductVariant[] {
  if (!Array.isArray(value) || value.length > 12) {
    throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
  }
  const names = new Set<string>();
  return value.map((item) => {
    if (item === null || typeof item !== 'object') {
      throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
    }
    const record = item as Record<string, unknown>;
    const name = parseText(record.name, 40).toLowerCase();
    const option = parseText(record.value, 40);
    if (names.has(name)) {
      throw new BadRequestException(MARKETPLACE_VALUES_INVALID);
    }
    names.add(name);
    return { name, value: option };
  });
}

function parseText(value: unknown, max: number): string {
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
