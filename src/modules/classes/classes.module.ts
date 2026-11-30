import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { ClassesController } from './classes.controller.js';
import { ClassesService } from './classes.service.js';

@Module({
  imports: [StaffModule],
  controllers: [ClassesController],
  providers: [ClassesService],
})
export class ClassesModule {}
