import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { JwtStrategy } from './jwt.strategy.js';

const SESSION_ID = '0b3f5a52-7d1e-4c55-9a77-5f0d6a1b2c3d';

interface SessionRow {
  id: string;
  userId: string;
  createdAt: Date;
  revokedAt: Date | null;
}

function strategy(
  user: Record<string, unknown> | null,
  stale = false,
  session: SessionRow | null = {
    id: SESSION_ID,
    userId: 'user-id',
    createdAt: new Date(),
    revokedAt: null,
  },
): JwtStrategy {
  const prisma = {
    userAccount: { findUnique: vi.fn(async () => user) },
    userSession: { findUnique: vi.fn(async () => session) },
    platformSetting: {
      findUnique: vi.fn(async () => ({ sessionMinutes: 60 })),
    },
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
        sid: SESSION_ID,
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
        sid: SESSION_ID,
        iat: 1_700_000_099,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a token issued in the same second as the password change', async () => {
    await expect(
      strategy(account, false).validate({
        sub: 'user-id',
        sid: SESSION_ID,
        iat: 1_700_000_100,
      }),
    ).resolves.toMatchObject({ id: 'user-id' });
  });
});

describe('JwtStrategy session id (BE-P0-05)', () => {
  const account = { id: 'user-id', email: 'owner@gym.test', roleId: 'role-id' };
  const rejected = new UnauthorizedException(
    'Authenticated_Session is required',
  );

  it('rejects a token without a session id', async () => {
    await expect(
      strategy(account).validate({ sub: 'user-id', iat: 1_700_000_000 }),
    ).rejects.toThrow(rejected);
  });

  it('rejects a session id that is not a UUID without querying it', async () => {
    await expect(
      strategy(account).validate({
        sub: 'user-id',
        sid: 'not-a-uuid',
        iat: 1_700_000_000,
      }),
    ).rejects.toThrow(rejected);
  });

  it('rejects a revoked session and a session of another account', async () => {
    const base = { id: SESSION_ID, createdAt: new Date() };
    await expect(
      strategy(account, false, {
        ...base,
        userId: 'user-id',
        revokedAt: new Date(),
      }).validate({
        sub: 'user-id',
        sid: SESSION_ID,
        iat: 1_700_000_000,
      }),
    ).rejects.toThrow(rejected);
    await expect(
      strategy(account, false, {
        ...base,
        userId: 'someone-else',
        revokedAt: null,
      }).validate({
        sub: 'user-id',
        sid: SESSION_ID,
        iat: 1_700_000_000,
      }),
    ).rejects.toThrow(rejected);
  });

  it('rejects a session older than sessionMinutes', async () => {
    await expect(
      strategy(account, false, {
        id: SESSION_ID,
        userId: 'user-id',
        createdAt: new Date(Date.now() - 61 * 60_000),
        revokedAt: null,
      }).validate({ sub: 'user-id', sid: SESSION_ID, iat: 1_700_000_000 }),
    ).rejects.toThrow(rejected);
  });
});
