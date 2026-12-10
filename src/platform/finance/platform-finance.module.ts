import { Module } from '@nestjs/common';
import { PlatformFinanceController } from './platform-finance.controller.js';
import { PlatformFinanceService } from './platform-finance.service.js';

@Module({
  controllers: [PlatformFinanceController],
  providers: [PlatformFinanceService],
})
export class PlatformFinanceModule {}
