import { Global, Module } from '@nestjs/common';
import { PostgresRateLimitStore } from './postgres-rate-limit.store.js';
import { RATE_LIMIT_STORE } from './rate-limit.store.js';

@Global()
@Module({
  providers: [{ provide: RATE_LIMIT_STORE, useClass: PostgresRateLimitStore }],
  exports: [RATE_LIMIT_STORE],
})
export class RateLimitModule {}
