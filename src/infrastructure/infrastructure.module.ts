import { DatabaseModule } from './persistence/prisma/database.module.js';
import { HealthModule } from './health/health.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import { Module } from '@nestjs/common';

@Module({
  imports: [DatabaseModule, HealthModule, RateLimitModule],
})
export class InfrastructureModule {}
