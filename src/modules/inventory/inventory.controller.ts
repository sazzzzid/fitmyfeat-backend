import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { INVENTORY_INVALID } from './inventory-rules.js';
import { InventoryService } from './inventory.service.js';

class InventoryDto {
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() category?: unknown;
  @IsOptional() @Allow() status?: unknown;
  @IsOptional() @Allow() location?: unknown;
  @IsOptional() @Allow() serial?: unknown;
  @IsOptional() @Allow() everyDays?: unknown;
  @IsOptional() @Allow() nextDue?: unknown;
  @IsOptional() @Allow() repairedOn?: unknown;
  @IsOptional() @Allow() note?: unknown;
  @IsOptional() @Allow() costPaise?: unknown;
  @IsOptional() @Allow() phone?: unknown;
  @IsOptional() @Allow() email?: unknown;
  @IsOptional() @Allow() sku?: unknown;
  @IsOptional() @Allow() unit?: unknown;
  @IsOptional() @Allow() onHand?: unknown;
  @IsOptional() @Allow() reorderAt?: unknown;
  @IsOptional() @Allow() supplierId?: unknown;
  @IsOptional() @Allow() delta?: unknown;
  @IsOptional() @Allow() itemId?: unknown;
  @IsOptional() @Allow() quantity?: unknown;
  @IsOptional() @Allow() amountPaise?: unknown;
  @IsOptional() @Allow() purchasedOn?: unknown;
}

class CategoryQueryDto {
  @IsOptional() @IsString({ message: INVENTORY_INVALID }) category?: string;
}

@Controller()
@RequirePermission('manage_gym_setup')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('equipment')
  equipment(@CurrentUser() user: AuthenticatedUser, @Query() query: CategoryQueryDto) {
    return this.inventory.equipment(user.id, query.category);
  }

  @Post('equipment')
  @HttpCode(201)
  addEquipment(@CurrentUser() user: AuthenticatedUser, @Body() body: InventoryDto) {
    return this.inventory.addEquipment(user.id, body);
  }

  @Get('equipment/:id')
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.inventory.detail(user.id, id);
  }

  @Patch('equipment/:id')
  @HttpCode(200)
  updateEquipment(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.updateEquipment(user.id, id, body);
  }

  @Post('equipment/:id/schedules')
  @HttpCode(201)
  schedule(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.addSchedule(user.id, id, body);
  }

  @Post('equipment/:id/repairs')
  @HttpCode(201)
  repair(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.addRepair(user.id, id, body);
  }

  @Post('maintenance-schedules/:id/complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.completeSchedule(user.id, id, body);
  }

  @Get('suppliers')
  suppliers(@CurrentUser() user: AuthenticatedUser) {
    return this.inventory.suppliers(user.id);
  }

  @Post('suppliers')
  @HttpCode(201)
  addSupplier(@CurrentUser() user: AuthenticatedUser, @Body() body: InventoryDto) {
    return this.inventory.addSupplier(user.id, body);
  }

  @Patch('suppliers/:id')
  @HttpCode(200)
  updateSupplier(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.updateSupplier(user.id, id, body);
  }

  @Get('inventory/alerts')
  alerts(@CurrentUser() user: AuthenticatedUser) {
    return this.inventory.alerts(user.id);
  }

  @Get('inventory')
  items(@CurrentUser() user: AuthenticatedUser) {
    return this.inventory.items(user.id);
  }

  @Post('inventory')
  @HttpCode(201)
  addItem(@CurrentUser() user: AuthenticatedUser, @Body() body: InventoryDto) {
    return this.inventory.addItem(user.id, body);
  }

  @Get('inventory/:id')
  item(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.inventory.itemDetail(user.id, id);
  }

  @Patch('inventory/:id')
  @HttpCode(200)
  updateItem(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.updateItem(user.id, id, body);
  }

  @Post('inventory/:id/stock')
  @HttpCode(200)
  stock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: InventoryDto) {
    return this.inventory.adjust(user.id, id, body);
  }

  @Get('purchases')
  purchases(@CurrentUser() user: AuthenticatedUser) {
    return this.inventory.purchases(user.id);
  }

  @Post('purchases')
  @HttpCode(201)
  addPurchase(@CurrentUser() user: AuthenticatedUser, @Body() body: InventoryDto) {
    return this.inventory.addPurchase(user.id, body);
  }
}
