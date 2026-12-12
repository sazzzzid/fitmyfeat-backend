import { createHash } from 'node:crypto';
import {
  BadRequestException,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { PASSWORD_TOO_SHORT } from '../../shared/http/validation/password.js';
import { AuthService } from './auth.service.js';

function throttleStub(): never {
  return {
    assertSignInAllowed: vi.fn(async () => undefined),
    recordSignInFailure: vi.fn(async () => undefined),
    limits: () => ({ lockoutThreshold: 10, lockoutMinutes: 15 }),
  } as never;
}

const FORGOT_MESSAGE =
  'If an account exists for that Email_Address, a reset link was sent';

describe('AuthService register', () => {
  const jwt = { sign: vi.fn(), signAsync: vi.fn() };
  const create = vi.fn();
  const prisma = {
    role: {
      findUnique: vi.fn(async () => ({ id: 'role-id', name: 'Gym_Owner' })),
    },
    userAccount: { create },
  };

  beforeEach(() => {
    create.mockReset();
    create.mockImplementation(async ({ data }) => ({ id: 'user-id', ...data }));
    jwt.sign.mockReset();
    jwt.signAsync.mockReset();
  });

  function service(): AuthService {
    return new AuthService(
      prisma as unknown as PrismaService,
      jwt as never,
      { send: vi.fn() } as never,
      { get: () => 'http://localhost:3001' } as never,
      throttleStub(),
    );
  }

  it('rejects password lengths 0, 9 and 129 and accepts 10 and 128 with spaces counted', async () => {
    await expect(
      service().register('owner@gym.test', ''),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service().register('owner@gym.test', 'z'.repeat(9)),
    ).rejects.toThrow(PASSWORD_TOO_SHORT);
    await expect(
      service().register('owner@gym.test', 'a'.repeat(129)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service().register('owner@gym.test', ' '.repeat(129)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();

    await service().register('owner@gym.test', ' '.repeat(10));
    await service().register(' other@gym.test ', 'a'.repeat(128));
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0]?.[0].data.passwordHash).not.toBe(
      ' '.repeat(10),
    );
    expect(create.mock.calls[1]?.[0].data.email).toBe('other@gym.test');
  }, 60_000);

  it('returns email and role without a password, hash, or token', async () => {
    const body = await service().register(
      'owner@gym.test',
      'long secret phrase',
    );
    expect(body).toEqual({ email: 'owner@gym.test', role: 'Gym_Owner' });
    expect(body).not.toHaveProperty('password');
    expect(body).not.toHaveProperty('passwordHash');
    expect(body).not.toHaveProperty('accessToken');
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  }, 30_000);
});

describe('AuthService currentUser', () => {
  const findUnique = vi.fn();
  const prisma = { userAccount: { findUnique } };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    {} as never,
    { send: vi.fn() } as never,
    { get: () => 'http://localhost:3001' } as never,
    throttleStub(),
  );

  beforeEach(() => {
    findUnique.mockReset();
  });

  it('returns the role name and only enabled permissions from the database', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'owner@gym.test',
      role: {
        name: 'Gym_Owner',
        permissions: [
          { permission: { name: 'manage_gym_setup' } },
          { permission: { name: 'create_gym' } },
          { permission: { name: 'not_a_phase_1_permission' } },
        ],
      },
    });

    await expect(
      service.currentUser({
        id: 'user-id',
        email: 'owner@gym.test',
        roleId: 'role-id',
      }),
    ).resolves.toEqual({
      id: 'user-id',
      email: 'owner@gym.test',
      role: 'Gym_Owner',
      permissions: ['create_gym', 'manage_gym_setup'],
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      select: expect.any(Object),
    });
    expect(
      await service.currentUser({
        id: 'user-id',
        email: 'owner@gym.test',
        roleId: 'role-id',
      }),
    ).not.toHaveProperty('staff');
  });

  it('omits gym screen permissions when the owner has no gym', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'imsazzid@gmail.com',
      role: {
        name: 'Gym_Owner',
        permissions: [
          { permission: { name: 'create_gym' } },
          { permission: { name: 'manage_owner_profile' } },
          { permission: { name: 'manage_gym_setup' } },
          { permission: { name: 'view_plans' } },
          { permission: { name: 'manage_gym_subscription' } },
          { permission: { name: 'manage_members' } },
          { permission: { name: 'manage_staff' } },
          { permission: { name: 'manage_gym_finance' } },
          { permission: { name: 'manage_communications' } },
          { permission: { name: 'manage_gym_marketplace' } },
        ],
      },
      gym: null,
    });
    await expect(
      service.currentUser({
        id: 'user-id',
        email: 'imsazzid@gmail.com',
        roleId: 'role-id',
      }),
    ).resolves.toMatchObject({
      permissions: [
        'create_gym',
        'manage_owner_profile',
        'manage_gym_setup',
        'view_plans',
        'manage_gym_subscription',
      ],
    });
  });

  it('uses the gym rows for an owner who has a gym and keeps other role permissions', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'owner@gym.test',
      role: {
        name: 'Gym_Owner',
        permissions: [
          { permission: { name: 'manage_members' } },
          { permission: { name: 'view_dashboard' } },
        ],
      },
      gym: {
        featurePermissions: [{ permission: 'manage_staff' }],
      },
    });
    await expect(
      service.currentUser({
        id: 'user-id',
        email: 'owner@gym.test',
        roleId: 'role-id',
      }),
    ).resolves.toMatchObject({
      role: 'Gym_Owner',
      permissions: ['view_dashboard', 'manage_staff'],
    });
  });

  it('adds staff access only when the account is a staff member', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'ria@gym.test',
      role: { name: 'Gym_Staff', permissions: [] },
      staffMember: {
        gymId: 'gym-id',
        title: 'trainer',
        canView: true,
        canCreate: false,
        canManage: false,
        disabledAt: null,
        template: { name: 'Staff' },
      },
    });
    await expect(
      service.currentUser({
        id: 'user-id',
        email: 'ria@gym.test',
        roleId: 'role-id',
      }),
    ).resolves.toMatchObject({
      role: 'Gym_Staff',
      permissions: [],
      staff: {
        gymId: 'gym-id',
        title: 'trainer',
        template: 'Staff',
        view: true,
        create: false,
        manage: false,
        disabled: false,
      },
    });
  });

  it('returns an empty permission list when every permission is disabled', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'owner@gym.test',
      role: { name: 'Custom_Role', permissions: [] },
    });

    await expect(
      service.currentUser({
        id: 'user-id',
        email: 'owner@gym.test',
        roleId: 'role-id',
      }),
    ).resolves.toEqual({
      id: 'user-id',
      email: 'owner@gym.test',
      role: 'Custom_Role',
      permissions: [],
    });
  });

  it('rejects a session whose account no longer exists', async () => {
    findUnique.mockResolvedValue(null);
    await expect(
      service.currentUser({
        id: 'missing',
        email: 'gone@gym.test',
        roleId: 'role-id',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthService signIn', () => {
  const signAsync = vi.fn(async () => 'token');
  const findUser = vi.fn();
  const findStaff = vi.fn();
  const prisma = {
    userAccount: { findUnique: findUser, update: vi.fn(async () => ({})) },
    staffMember: { findUnique: findStaff },
    userSession: { create: vi.fn(async () => ({ id: 'session-1' })) },
    userLogin: { create: vi.fn(async () => ({})) },
    $queryRaw: vi.fn(async () => [{ count: 1, locked: false }]),
  };
  const account = (passwordHash: string) => ({
    id: 'staff-id',
    passwordHash,
    failedSignInCount: 0,
    lockedUntil: null,
  });
  const service = new AuthService(
    prisma as unknown as PrismaService,
    { signAsync } as never,
    { send: vi.fn() } as never,
    { get: () => 'http://localhost:3001' } as never,
    throttleStub(),
  );

  beforeEach(() => {
    signAsync.mockClear();
    findUser.mockReset();
    findStaff.mockReset();
  });

  it('rejects a disabled staff account after the correct password and keeps a wrong password as 401', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    findUser.mockResolvedValue(account(passwordHash));
    findStaff.mockResolvedValue({ disabledAt: new Date() });
    await expect(
      service.signIn('ria@gym.test', 'wrong-password'),
    ).rejects.toThrow('Email_Address and password do not match a User_Account');
    expect(findStaff).not.toHaveBeenCalled();
    await expect(
      service.signIn('ria@gym.test', 'correct-password'),
    ).rejects.toThrow('Staff account is disabled');
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('issues a token for an active staff account with every flag off', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    findUser.mockResolvedValue(account(passwordHash));
    findStaff.mockResolvedValue({ disabledAt: null, canView: false });
    await expect(
      service.signIn('ria@gym.test', 'correct-password'),
    ).resolves.toEqual({
      accessToken: 'token',
    });
  });
});

describe('AuthService forgotPassword', () => {
  const findUnique = vi.fn();
  const update = vi.fn();
  const queryRaw = vi.fn();
  const executeRaw = vi.fn();
  const send = vi.fn();
  const prisma = {
    userAccount: { findUnique, update },
    $queryRaw: queryRaw,
    $executeRaw: executeRaw,
  };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    {} as never,
    { send } as never,
    { get: () => 'https://app.fitmyfeat.com/' } as never,
    throttleStub(),
  );

  beforeEach(() => {
    findUnique.mockReset();
    update.mockReset();
    queryRaw.mockReset();
    executeRaw.mockReset();
    send.mockReset();
    update.mockResolvedValue({});
    queryRaw.mockResolvedValue([{ open: false }]);
    executeRaw.mockResolvedValue(1);
    send.mockResolvedValue(undefined);
  });

  it('rejects a missing or invalid email before lookup', async () => {
    await expect(service.forgotPassword('  ')).rejects.toThrow(
      'Email_Address is required',
    );
    await expect(service.forgotPassword('not-an-email')).rejects.toThrow(
      'Email_Address is not valid',
    );
    expect(findUnique).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('returns the same message for an unknown email and sends nothing', async () => {
    findUnique.mockResolvedValue(null);
    await expect(service.forgotPassword('missing@gym.test')).resolves.toEqual({
      message: FORGOT_MESSAGE,
    });
    expect(update).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('stores a hash of a new token and emails the raw token once', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'Owner@gym.test',
      passwordResetExpiresAt: null,
    });
    await expect(service.forgotPassword('owner@gym.test')).resolves.toEqual({
      message: FORGOT_MESSAGE,
    });
    expect(executeRaw).toHaveBeenCalledOnce();
    const storedHash = executeRaw.mock.calls[0]?.slice(1)[0];
    expect(storedHash).toMatch(/^[a-f0-9]{64}$/);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toBe('Owner@gym.test');
    const url = new URL(send.mock.calls[0]?.[1]);
    expect(url.origin + url.pathname).toBe(
      'https://app.fitmyfeat.com/reset-password',
    );
    const token = url.searchParams.get('token') ?? '';
    expect(token.length).toBeGreaterThan(0);
    expect(createHash('sha256').update(token).digest('hex')).toBe(storedHash);
  });

  it('does not send another email while a reset is still unexpired', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'owner@gym.test',
    });
    queryRaw.mockResolvedValue([{ open: true }]);
    await expect(service.forgotPassword('owner@gym.test')).resolves.toEqual({
      message: FORGOT_MESSAGE,
    });
    expect(executeRaw).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('clears the stored token when the email send fails', async () => {
    findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'owner@gym.test',
      passwordResetExpiresAt: new Date(Date.now() - 1000),
    });
    send.mockRejectedValue(new Error('provider down'));
    await expect(
      service.forgotPassword('owner@gym.test'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(executeRaw).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]?.[0]).toEqual({
      where: { id: 'user-id' },
      data: {
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });
  });
});

describe('AuthService resetPassword', () => {
  const executeRaw = vi.fn();
  const queryRaw = vi.fn();
  const prisma = { $executeRaw: executeRaw, $queryRaw: queryRaw };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    {} as never,
    { send: vi.fn() } as never,
    { get: () => 'https://app.fitmyfeat.com' } as never,
    throttleStub(),
  );

  beforeEach(() => {
    executeRaw.mockReset();
    queryRaw.mockReset();
    queryRaw.mockResolvedValue([{ email: 'owner@gym.test' }]);
  });

  it('rejects a password outside 1 to 128 characters before looking up a token', async () => {
    await expect(service.resetPassword('token', '')).rejects.toThrow(
      'Password is not accepted',
    );
    await expect(
      service.resetPassword('token', 'a'.repeat(129)),
    ).rejects.toThrow('Password is not accepted');
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('rejects a missing or unknown token', async () => {
    executeRaw.mockResolvedValue(0);
    queryRaw.mockResolvedValue([]);
    await expect(service.resetPassword('', 'new-password')).rejects.toThrow(
      'Password reset is not valid',
    );
    expect(executeRaw).not.toHaveBeenCalled();
    await expect(
      service.resetPassword('missing-token', 'new-password'),
    ).rejects.toThrow('Password reset is not valid');
  });

  it('replaces the password hash and clears the reset token', async () => {
    executeRaw.mockResolvedValue(1);
    await expect(
      service.resetPassword('raw-token', 'new-password'),
    ).resolves.toEqual({
      message: 'Password was reset',
    });
    const values = executeRaw.mock.calls[0]?.slice(1) as string[];
    expect(values).toContain(
      createHash('sha256').update('raw-token').digest('hex'),
    );
    const passwordHash = values.find((value) => value.startsWith('$2'));
    expect(passwordHash).toBeDefined();
    expect(await bcrypt.compare('new-password', passwordHash ?? '')).toBe(true);
  }, 30_000);
});

describe('AuthService signOut and signInBody (BE-P0-05)', () => {
  const SECRET = 'unit-test-secret';
  const SESSION = '0b3f5a52-7d1e-4c55-9a77-5f0d6a1b2c3d';
  const USER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { algorithm: 'HS256' },
  });
  const updateMany = vi.fn(async () => ({ count: 1 }));
  function service(returnInBody?: boolean): AuthService {
    return new AuthService(
      { userSession: { updateMany } } as unknown as PrismaService,
      jwt,
      { send: vi.fn() } as never,
      {
        get: (key: string) =>
          key === 'returnAccessTokenInBody' ? returnInBody : undefined,
      } as never,
      throttleStub(),
    );
  }
  beforeEach(() => updateMany.mockClear());

  it('revokes the session of a validly signed token, even an expired one', async () => {
    const live = await jwt.signAsync({ sub: USER, sid: SESSION });
    const expired = await jwt.signAsync(
      { sub: USER, sid: SESSION },
      { expiresIn: -10 },
    );
    await service().signOut([live, expired]);
    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: SESSION, userId: USER, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('ignores a forged, malformed, or sid-less token and never throws', async () => {
    const forged = await new JwtService({ secret: 'other-secret' }).signAsync({
      sub: USER,
      sid: SESSION,
    });
    const noSid = await jwt.signAsync({ sub: USER });
    const badSid = await jwt.signAsync({ sub: USER, sid: 'x' });
    await expect(
      service().signOut([forged, noSid, badSid, 'not.a.jwt']),
    ).resolves.toBeUndefined();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('returns the token in the body unless the flag is false', () => {
    expect(service().signInBody('tok')).toEqual({ accessToken: 'tok' });
    expect(service(true).signInBody('tok')).toEqual({ accessToken: 'tok' });
    expect(service(false).signInBody('tok')).toEqual({});
  });
});
