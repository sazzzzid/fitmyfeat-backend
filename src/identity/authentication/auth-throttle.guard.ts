import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  AuthThrottleService,
  type AuthThrottleKind,
} from './auth-throttle.service.js';

const AUTH_THROTTLE_KEY = 'authThrottle';

/**
 * Per-IP throttle for one auth route. `request.ip` follows TRUST_PROXY, so
 * behind a proxy every client gets its own counter once that is set.
 */
@Injectable()
export class AuthThrottleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly throttle: AuthThrottleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const kind = this.reflector.get<AuthThrottleKind | undefined>(
      AUTH_THROTTLE_KEY,
      context.getHandler(),
    );
    if (!kind) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    await this.throttle.assertIp(
      kind,
      request.ip ?? request.socket?.remoteAddress ?? 'unknown',
    );
    return true;
  }
}

export const AuthThrottle = (kind: AuthThrottleKind) =>
  applyDecorators(
    SetMetadata(AUTH_THROTTLE_KEY, kind),
    UseGuards(AuthThrottleGuard),
  );
