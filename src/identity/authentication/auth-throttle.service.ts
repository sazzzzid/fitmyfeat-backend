import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthThrottleConfiguration } from '../../config/configuration.js';
import {
  isOverLimit,
  retryAfterSeconds,
  windowFor,
} from '../../infrastructure/rate-limit/rate-limit-window.js';
import {
  RATE_LIMIT_STORE,
  type RateLimitStore,
} from '../../infrastructure/rate-limit/rate-limit.store.js';
import { logSecurityEvent } from '../../infrastructure/telemetry/security-events.js';
import { TooManyAttemptsException } from '../../shared/http/filters/too-many-attempts.exception.js';

export type AuthThrottleKind =
  'sign_in' | 'forgot_password' | 'register' | 'reset_password';

const MINUTE = 60_000;

const WINDOW_MS: Record<AuthThrottleKind | 'sign_in_failure', number> = {
  sign_in: 15 * MINUTE,
  sign_in_failure: 15 * MINUTE,
  forgot_password: 60 * MINUTE,
  register: 60 * MINUTE,
  reset_password: 60 * MINUTE,
};

const DEFAULT_LIMITS: AuthThrottleConfiguration = {
  signInPerIp: 20,
  signInFailuresPerEmail: 5,
  forgotPasswordPerIp: 5,
  registerPerIp: 10,
  resetPasswordPerIp: 10,
  lockoutThreshold: 10,
  lockoutMinutes: 15,
};

/**
 * Auth throttling (BE-P0-02). Always on and separate from the platform rate
 * limit. Counters live in the shared store, so every process sees them.
 */
@Injectable()
export class AuthThrottleService {
  constructor(
    @Inject(RATE_LIMIT_STORE) private readonly store: RateLimitStore,
    private readonly config: ConfigService,
  ) {}

  limits(): AuthThrottleConfiguration {
    return (
      this.config.get<AuthThrottleConfiguration>('authThrottle') ??
      DEFAULT_LIMITS
    );
  }

  /** Counts one request from `ip` and refuses with 429 once over the limit. */
  async assertIp(kind: AuthThrottleKind, ip: string): Promise<void> {
    const limit = this.ipLimit(kind);
    const windowMs = WINDOW_MS[kind];
    const now = new Date();
    const counted = await this.store.hit(
      `auth:${kind}:ip:${ip}`,
      windowMs,
      now,
    );
    if (isOverLimit(counted.count, limit)) {
      logSecurityEvent('auth_throttled', { kind, scope: 'ip', ip });
      throw new TooManyAttemptsException(
        retryAfterSeconds(now, windowFor(now, windowMs)),
      );
    }
  }

  /** Refuses with 429 when this email key already has too many failed sign-ins. */
  async assertSignInAllowed(emailKey: string): Promise<void> {
    const windowMs = WINDOW_MS.sign_in_failure;
    const now = new Date();
    const counted = await this.store.peek(
      this.failureKey(emailKey),
      windowMs,
      now,
    );
    if (counted.count >= this.limits().signInFailuresPerEmail) {
      logSecurityEvent('auth_throttled', { kind: 'sign_in', scope: 'email' });
      throw new TooManyAttemptsException(
        retryAfterSeconds(now, windowFor(now, windowMs)),
      );
    }
  }

  /** Counts one failed sign-in for an email key, whether or not an account has it. */
  async recordSignInFailure(emailKey: string): Promise<void> {
    await this.store.hit(this.failureKey(emailKey), WINDOW_MS.sign_in_failure);
  }

  private ipLimit(kind: AuthThrottleKind): number {
    const limits = this.limits();
    return {
      sign_in: limits.signInPerIp,
      forgot_password: limits.forgotPasswordPerIp,
      register: limits.registerPerIp,
      reset_password: limits.resetPasswordPerIp,
    }[kind];
  }

  /** The email key is hashed so the counter table holds no addresses. */
  private failureKey(emailKey: string): string {
    return `auth:sign_in_failure:email:${createHash('sha256').update(emailKey).digest('hex')}`;
  }
}
