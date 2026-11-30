import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

@Module({
  imports: [StaffModule],
  controllers: [InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}
