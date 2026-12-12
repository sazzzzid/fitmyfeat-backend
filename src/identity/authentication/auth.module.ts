import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ACCESS_TOKEN_MAX_AGE_SECONDS } from './access-cookie.js';
import { AuthController } from './auth.controller.js';
import { AuthThrottleGuard } from './auth-throttle.guard.js';
import { AuthThrottleService } from './auth-throttle.service.js';
import { AuthService } from './auth.service.js';
import { PasswordResetMailer } from './password-reset-mailer.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwtSecret'),
        signOptions: {
          expiresIn: ACCESS_TOKEN_MAX_AGE_SECONDS,
          algorithm: 'HS256' as const,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthThrottleService,
    AuthThrottleGuard,
    PasswordResetMailer,
    JwtStrategy,
  ],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
