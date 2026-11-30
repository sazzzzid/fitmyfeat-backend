import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  CATEGORIES,
  INVENTORY_INVALID,
  addDays,
  parseDelta,
  parseEquipment,
  parseItem,
  parsePurchase,
  parseRepair,
  parseSchedule,
  parseSupplier,
} from './inventory-rules.js';

const GYM_NOT_ACTIVE = 'Inventory management requires an active gym';
const EQUIPMENT_NOT_FOUND = 'Equipment was not found';
const EQUIPMENT_RETIRED = 'Equipment is retired';
const SCHEDULE_NOT_FOUND = 'Maintenance schedule was not found';
const SUPPLIER_NOT_FOUND = 'Supplier was not found';
const ITEM_NOT_FOUND = 'Inventory item was not found';
const SKU_USED = 'SKU is already used';
const STOCK_NEGATIVE = 'Stock cannot be negative';
const STOCK_LIMIT = 'Stock limit reached';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async equipment(callerId: string, category?: string) {
    const gymId = await this.activeGym(callerId);
    if (category !== undefined && !(CATEGORIES as readonly string[]).includes(category)) {
      throw new BadRequestException(INVENTORY_INVALID);
    }
    const rows = await this.prisma.equipment.findMany({
      where: { gymId, ...(category ? { category } : {}) },
      orderBy: { name: 'asc' },
    });
    return { equipment: rows.map(presentEquipment) };
  }

  async addEquipment(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseEquipment(body, false);
    const row = await this.prisma.equipment.create({
      data: { gymId, name: values.name!, category: values.category!, status: values.status ?? 'available', location: values.location ?? null, serial: values.serial ?? null },
    });
    return presentEquipment(row);
  }

  async updateEquipment(callerId: string, equipmentId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.piece(gymId, equipmentId);
    return presentEquipment(await this.prisma.equipment.update({ where: { id: equipmentId }, data: parseEquipment(body, true) }));
  }

  async detail(callerId: string, equipmentId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.prisma.equipment.findFirst({
      where: { id: this.uuid(equipmentId, EQUIPMENT_NOT_FOUND), gymId },
      include: {
        schedules: { orderBy: { nextDue: 'asc' } },
        repairs: { orderBy: { repairedOn: 'desc' }, take: 20 },
      },
    });
    if (!row) throw new NotFoundException(EQUIPMENT_NOT_FOUND);
    return {
      ...presentEquipment(row),
      schedules: row.schedules.map(presentSchedule),
      repairs: row.repairs.map(presentRepair),
    };
  }

  async addSchedule(callerId: string, equipmentId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const equipment = await this.piece(gymId, equipmentId);
    if (equipment.status === 'retired') throw new ConflictException(EQUIPMENT_RETIRED);
    const values = parseSchedule(body);
    const row = await this.prisma.maintenanceSchedule.create({ data: { gymId, equipmentId: equipment.id, ...values } });
    return presentSchedule(row);
  }

  async completeSchedule(callerId: string, scheduleId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const schedule = await this.schedule(gymId, scheduleId);
    if (schedule.equipment.status === 'retired') throw new ConflictException(EQUIPMENT_RETIRED);
    const note = bodyNote(body) ?? 'Maintenance completed';
    const today = new Date().toISOString().slice(0, 10);
    const repair = await this.prisma.$transaction(async (tx) => {
      await tx.maintenanceSchedule.update({
        where: { id: schedule.id },
        data: { nextDue: addDays(today, schedule.everyDays) },
      });
      return tx.equipmentRepair.create({
        data: { gymId, equipmentId: schedule.equipmentId, repairedOn: new Date(`${today}T00:00:00.000Z`), note, costPaise: null },
      });
    });
    return presentRepair(repair);
  }

  async addRepair(callerId: string, equipmentId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const equipment = await this.piece(gymId, equipmentId);
    const values = parseRepair(body);
    return presentRepair(await this.prisma.equipmentRepair.create({ data: { gymId, equipmentId: equipment.id, ...values } }));
  }

  async suppliers(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.supplier.findMany({ where: { gymId }, orderBy: { name: 'asc' } });
    return { suppliers: rows.map(presentSupplier) };
  }

  async addSupplier(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseSupplier(body, false);
    return presentSupplier(await this.prisma.supplier.create({ data: { gymId, name: values.name!, phone: values.phone ?? null, email: values.email ?? null } }));
  }

  async updateSupplier(callerId: string, supplierId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.supplier(gymId, supplierId);
    return presentSupplier(await this.prisma.supplier.update({ where: { id: supplierId }, data: parseSupplier(body, true) }));
  }

  async items(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.inventoryItem.findMany({ where: { gymId }, include: { supplier: { select: { id: true, name: true } } }, orderBy: { name: 'asc' } });
    return { items: rows.map(presentItem) };
  }

  async addItem(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseItem(body, false);
    if (values.supplierId) await this.supplier(gymId, values.supplierId);
    try {
      const row = await this.prisma.inventoryItem.create({
        data: { gymId, name: values.name!, sku: values.sku ?? null, unit: values.unit ?? 'pcs', onHand: values.onHand ?? 0, reorderAt: values.reorderAt ?? 0, supplierId: values.supplierId ?? null },
        include: { supplier: { select: { id: true, name: true } } },
      });
      return presentItem(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(SKU_USED);
      throw error;
    }
  }

  async updateItem(callerId: string, itemId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.item(gymId, itemId);
    const values = parseItem(body, true);
    if (values.supplierId) await this.supplier(gymId, values.supplierId);
    try {
      const row = await this.prisma.inventoryItem.update({
        where: { id: itemId },
        data: values,
        include: { supplier: { select: { id: true, name: true } }, movements: { orderBy: { createdAt: 'desc' }, take: 20 } },
      });
      return { ...presentItem(row), movements: row.movements.map(presentMovement) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(SKU_USED);
      throw error;
    }
  }

  async itemDetail(callerId: string, itemId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.prisma.inventoryItem.findFirst({
      where: { id: this.uuid(itemId, ITEM_NOT_FOUND), gymId },
      include: { supplier: { select: { id: true, name: true } }, movements: { orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!row) throw new NotFoundException(ITEM_NOT_FOUND);
    return { ...presentItem(row), movements: row.movements.map(presentMovement) };
  }

  async adjust(callerId: string, itemId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const item = await this.item(gymId, itemId);
    const values = parseDelta(body);
    const onHand = this.nextStock(item.onHand, values.delta);
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.inventoryItem.update({ where: { id: item.id }, data: { onHand }, include: { supplier: { select: { id: true, name: true } } } });
      await tx.stockMovement.create({ data: { gymId, itemId: item.id, kind: 'adjustment', delta: values.delta, note: values.note } });
      return row;
    });
    return presentItem(saved);
  }

  async alerts(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.inventoryItem.findMany({ where: { gymId }, include: { supplier: { select: { id: true, name: true } } }, orderBy: { name: 'asc' }, take: 500 });
    return { alerts: rows.filter((row) => row.onHand <= row.reorderAt).slice(0, 50).map(presentItem) };
  }

  async purchases(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.purchase.findMany({
      where: { gymId },
      include: { supplier: { select: { name: true } }, item: { select: { name: true } } },
      orderBy: { purchasedOn: 'desc' },
      take: 50,
    });
    return { purchases: rows.map(presentPurchase) };
  }

  async addPurchase(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parsePurchase(body);
    await this.supplier(gymId, values.supplierId);
    const item = await this.item(gymId, values.itemId);
    const onHand = this.nextStock(item.onHand, values.quantity);
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.inventoryItem.update({ where: { id: item.id }, data: { onHand } });
      await tx.stockMovement.create({
        data: { gymId, itemId: item.id, kind: 'purchase', delta: values.quantity, note: values.note ?? 'Purchase' },
      });
      return tx.purchase.create({
        data: { gymId, ...values },
        include: { supplier: { select: { name: true } }, item: { select: { name: true } } },
      });
    });
    return presentPurchase(row);
  }

  private nextStock(onHand: number, delta: number) {
    const next = onHand + delta;
    if (next < 0) throw new ConflictException(STOCK_NEGATIVE);
    if (next > 1_000_000) throw new ConflictException(STOCK_LIMIT);
    return next;
  }

  private async piece(gymId: string, equipmentId: string) {
    const row = await this.prisma.equipment.findFirst({ where: { id: this.uuid(equipmentId, EQUIPMENT_NOT_FOUND), gymId } });
    if (!row) throw new NotFoundException(EQUIPMENT_NOT_FOUND);
    return row;
  }

  private async schedule(gymId: string, scheduleId: string) {
    const row = await this.prisma.maintenanceSchedule.findFirst({
      where: { id: this.uuid(scheduleId, SCHEDULE_NOT_FOUND), gymId },
      include: { equipment: true },
    });
    if (!row) throw new NotFoundException(SCHEDULE_NOT_FOUND);
    return row;
  }

  private async supplier(gymId: string, supplierId: string) {
    const row = await this.prisma.supplier.findFirst({ where: { id: this.uuid(supplierId, SUPPLIER_NOT_FOUND), gymId } });
    if (!row) throw new NotFoundException(SUPPLIER_NOT_FOUND);
    return row;
  }

  private async item(gymId: string, itemId: string) {
    const row = await this.prisma.inventoryItem.findFirst({ where: { id: this.uuid(itemId, ITEM_NOT_FOUND), gymId } });
    if (!row) throw new NotFoundException(ITEM_NOT_FOUND);
    return row;
  }

  private uuid(value: string, message: string) {
    if (!isUUID(value)) throw new NotFoundException(message);
    return value;
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function presentEquipment(row: { id: string; name: string; category: string; status: string; location: string | null; serial: string | null }) {
  return { id: row.id, name: row.name, category: row.category, status: row.status, location: row.location, serial: row.serial };
}

function presentSchedule(row: { id: string; name: string; everyDays: number; nextDue: Date }) {
  return { id: row.id, name: row.name, everyDays: row.everyDays, nextDue: row.nextDue.toISOString().slice(0, 10) };
}

function presentRepair(row: { id: string; repairedOn: Date; note: string; costPaise: number | null }) {
  return { id: row.id, repairedOn: row.repairedOn.toISOString().slice(0, 10), note: row.note, costPaise: row.costPaise };
}

function presentSupplier(row: { id: string; name: string; phone: string | null; email: string | null }) {
  return { id: row.id, name: row.name, phone: row.phone, email: row.email };
}

function presentItem(row: { id: string; name: string; sku: string | null; unit: string; onHand: number; reorderAt: number; supplier: { id: string; name: string } | null }) {
  return { id: row.id, name: row.name, sku: row.sku, unit: row.unit, onHand: row.onHand, reorderAt: row.reorderAt, lowStock: row.onHand <= row.reorderAt, supplier: row.supplier };
}

function presentMovement(row: { id: string; kind: string; delta: number; note: string; createdAt: Date }) {
  return { id: row.id, kind: row.kind, delta: row.delta, note: row.note, createdAt: row.createdAt.toISOString() };
}

function presentPurchase(row: { id: string; quantity: number; amountPaise: number; purchasedOn: Date; note: string | null; supplier: { name: string }; item: { name: string } }) {
  return { id: row.id, supplierName: row.supplier.name, itemName: row.item.name, quantity: row.quantity, amountPaise: row.amountPaise, purchasedOn: row.purchasedOn.toISOString().slice(0, 10), note: row.note };
}

function bodyNote(body: object): string | null {
  const note = (body as { note?: unknown }).note;
  if (note === undefined) return null;
  if (typeof note !== 'string' || note.length < 1 || note.length > 300 || !/[^\s]/.test(note)) {
    throw new BadRequestException(INVENTORY_INVALID);
  }
  return note;
}
