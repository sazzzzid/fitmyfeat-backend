import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { JwtStrategy } from './jwt.strategy.js';

function strategy(
  user: Record<string, unknown> | null,
  stale = false,
): JwtStrategy {
  const prisma = {
    userAccount: { findUnique: vi.fn(async () => user) },
    $queryRaw: vi.fn(async () => [{ stale, changed: stale }]),
  };
  return new JwtStrategy(
    { get: () => 'test-secret' } as never,
    prisma as unknown as PrismaService,
  );
}

describe('JwtStrategy password change', () => {
  const account = {
    id: 'user-id',
    email: 'owner@gym.test',
    roleId: 'role-id',
  };

  it('accepts a token when the password has never been reset', async () => {
    await expect(
      strategy({ ...account, passwordChangedAt: null }).validate({
        sub: 'user-id',
        iat: 1_700_000_000,
      }),
    ).resolves.toEqual({
      id: 'user-id',
      email: 'owner@gym.test',
      roleId: 'role-id',
    });
  });

  it('rejects a token issued before the password change', async () => {
    await expect(
      strategy(account, true).validate({
        sub: 'user-id',
        iat: 1_700_000_099,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a token issued in the same second as the password change', async () => {
    await expect(
      strategy(account, false).validate({
        sub: 'user-id',
        iat: 1_700_000_100,
      }),
    ).resolves.toMatchObject({ id: 'user-id' });
  });
});
