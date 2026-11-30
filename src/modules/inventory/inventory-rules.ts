import { BadRequestException } from '@nestjs/common';

export const INVENTORY_INVALID = 'Inventory values are not valid';
export const CATEGORIES = ['cardio', 'strength', 'free_weights', 'machines', 'accessories', 'other'] as const;
export const STATUSES = ['available', 'in_use', 'maintenance', 'retired'] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEquipment(body: object, partial: boolean) {
  const record = body as { name?: unknown; category?: unknown; status?: unknown; location?: unknown; serial?: unknown };
  const values: { name?: string; category?: string; status?: string; location?: string | null; serial?: string | null } = {};
  if (record.name !== undefined) values.name = required(text(record.name, 80));
  if (record.category !== undefined) {
    if (!includes(CATEGORIES, record.category)) invalid();
    values.category = record.category;
  }
  if (record.status !== undefined) {
    if (!includes(STATUSES, record.status)) invalid();
    values.status = record.status;
  }
  if (record.location !== undefined) values.location = record.location === null ? null : required(text(record.location, 80));
  if (record.serial !== undefined) values.serial = record.serial === null ? null : required(text(record.serial, 40));
  if (!partial && (values.name === undefined || values.category === undefined)) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  return values;
}

export function parseSchedule(body: object) {
  const record = body as { name?: unknown; everyDays?: unknown; nextDue?: unknown };
  const name = required(text(record.name, 80));
  return { name, everyDays: integer(record.everyDays, 1, 365), nextDue: utc(day(record.nextDue)) };
}

export function parseRepair(body: object) {
  const record = body as { repairedOn?: unknown; note?: unknown; costPaise?: unknown };
  const note = required(text(record.note, 300));
  const costPaise = record.costPaise === undefined ? null : integer(record.costPaise, 0, 100_000_000);
  return { repairedOn: utc(day(record.repairedOn)), note, costPaise };
}

export function parseSupplier(body: object, partial: boolean) {
  const record = body as { name?: unknown; phone?: unknown; email?: unknown };
  const values: { name?: string; phone?: string | null; email?: string | null } = {};
  if (record.name !== undefined) values.name = required(text(record.name, 80));
  if (record.phone !== undefined) values.phone = record.phone === null ? null : required(text(record.phone, 40));
  if (record.email !== undefined) {
    values.email = record.email === null ? null : typeof record.email === 'string' && record.email.length <= 80 && EMAIL.test(record.email) ? record.email : invalid();
  }
  if (!partial && values.name === undefined) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  return values;
}

export function parseItem(body: object, partial: boolean) {
  const record = body as { name?: unknown; sku?: unknown; unit?: unknown; onHand?: unknown; reorderAt?: unknown; supplierId?: unknown };
  const values: { name?: string; sku?: string | null; unit?: string; onHand?: number; reorderAt?: number; supplierId?: string | null } = {};
  if (record.name !== undefined) values.name = required(text(record.name, 80));
  if (record.sku !== undefined) {
    if (record.sku === null) values.sku = null;
    else if (typeof record.sku !== 'string' || !/^[A-Za-z0-9-]{1,40}$/.test(record.sku)) invalid();
    else values.sku = record.sku.toUpperCase();
  }
  if (record.unit !== undefined) values.unit = required(text(record.unit, 20));
  if (record.onHand !== undefined) values.onHand = integer(record.onHand, 0, 1_000_000);
  if (record.reorderAt !== undefined) values.reorderAt = integer(record.reorderAt, 0, 1_000_000);
  if (record.supplierId !== undefined) values.supplierId = record.supplierId === null ? null : uuid(record.supplierId);
  if (!partial && values.name === undefined) invalid();
  if (partial && Object.keys(values).length === 0) invalid();
  return values;
}

export function parseDelta(body: object) {
  const record = body as { delta?: unknown; note?: unknown };
  const delta = integer(record.delta, -100_000, 100_000);
  if (delta === 0) invalid();
  return { delta, note: required(text(record.note, 200)) };
}

export function parsePurchase(body: object) {
  const record = body as { supplierId?: unknown; itemId?: unknown; quantity?: unknown; amountPaise?: unknown; purchasedOn?: unknown; note?: unknown };
  const note = record.note === undefined ? null : required(text(record.note, 200));
  return {
    supplierId: uuid(record.supplierId),
    itemId: uuid(record.itemId),
    quantity: integer(record.quantity, 1, 100_000),
    amountPaise: integer(record.amountPaise, 0, 100_000_000),
    purchasedOn: utc(day(record.purchasedOn)),
    note,
  };
}

export function addDays(day: string, days: number): Date {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function required<T>(value: T | null): T {
  if (value === null) invalid();
  return value;
}

function includes(list: readonly string[], value: unknown): value is string {
  return typeof value === 'string' && list.includes(value);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/[^\s]/.test(value)) return null;
  return value;
}

function integer(value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) invalid();
  return value as number;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) invalid();
  return value;
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) invalid();
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid();
  return value;
}

function utc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function invalid(): never {
  throw new BadRequestException(INVENTORY_INVALID);
}
