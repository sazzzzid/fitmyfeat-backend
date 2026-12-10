import { BadRequestException } from '@nestjs/common';

export const CONTENT_INVALID = 'Website content is not valid';
export const IMAGE_INVALID = 'Website image must be an image';
export const GALLERY_LIMIT = 'Gallery limit reached';
export const GALLERY_NOT_FOUND = 'Gallery image was not found';
export const TESTIMONIAL_LIMIT = 'Testimonial limit reached';
export const TESTIMONIAL_NOT_FOUND = 'Testimonial was not found';
export const GYM_NOT_ACTIVE = 'Website management requires an active gym';

const FACILITY = /^[\w .,&-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseContent(body: object) {
  const record = body as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  assignText(values, record, 'headline', 80);
  assignText(values, record, 'intro', 300);
  assignText(values, record, 'about', 2000);
  assignText(values, record, 'phone', 40);
  assignText(values, record, 'address', 200);
  assignText(values, record, 'seoTitle', 70);
  assignText(values, record, 'seoDescription', 160);
  if (record.email !== undefined) {
    values.email = record.email === null ? null : typeof record.email === 'string' && record.email.length <= 80 && EMAIL.test(record.email) ? record.email : invalid();
  }
  if (record.mapsUrl !== undefined) {
    values.mapsUrl = record.mapsUrl === null ? null : typeof record.mapsUrl === 'string' && /^https:\/\/\S{4,188}$/.test(record.mapsUrl) ? record.mapsUrl : invalid();
  }
  for (const flag of ['enquiriesEnabled', 'trialsEnabled', 'showPlans'] as const) {
    if (record[flag] !== undefined) {
      if (typeof record[flag] !== 'boolean') invalid();
      values[flag] = record[flag];
    }
  }
  if (record.facilities !== undefined) values.facilities = labels(record.facilities);
  if (record.trainerIds !== undefined) values.trainerIds = ids(record.trainerIds);
  if (record.productIds !== undefined) values.productIds = ids(record.productIds);
  if (Object.keys(values).length === 0) invalid();
  return values;
}

export function parseTestimonial(body: object) {
  const record = body as { name?: unknown; quote?: unknown };
  const name = text(record.name, 80);
  const quote = text(record.quote, 300);
  if (!name || !quote) invalid();
  return { name, quote };
}

function assignText(values: Record<string, unknown>, record: Record<string, unknown>, key: string, max: number) {
  if (record[key] === undefined) return;
  values[key] = record[key] === null ? null : text(record[key], max) ?? invalid();
}

function labels(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) invalid();
  const items = value.map((item) => {
    if (typeof item !== 'string' || !FACILITY.test(item) || !/\S/.test(item)) invalid();
    return item;
  });
  if (new Set(items).size !== items.length) invalid();
  return items;
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) invalid();
  const items = value.map((item) => {
    if (typeof item !== 'string' || !UUID.test(item)) invalid();
    return item;
  });
  if (new Set(items).size !== items.length) invalid();
  return items;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function invalid(): never {
  throw new BadRequestException(CONTENT_INVALID);
}
