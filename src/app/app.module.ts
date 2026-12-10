import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ApiUsageMiddleware } from '../infrastructure/telemetry/api-usage.middleware.js';
import { JwtAuthGuard } from '../identity/authentication/jwt-auth.guard.js';
import { PermissionsGuard } from './permissions.guard.js';
import { PlatformPolicyGuard } from '../platform/settings/platform-policy.guard.js';
import configuration from '../config/configuration.js';
import { InfrastructureModule } from '../infrastructure/infrastructure.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { GymModule } from '../gym/gym.module.js';
import { MarketplaceModule } from '../marketplace/marketplace.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    InfrastructureModule,
    IdentityModule,
    PlatformModule,
    GymModule,
    MarketplaceModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: PlatformPolicyGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ApiUsageMiddleware).forRoutes('{*path}');
  }
}
