import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTHENTICATED_KEY } from '../shared/http/decorators/authenticated.decorator.js';
import { IS_PUBLIC_KEY } from '../shared/http/decorators/public.decorator.js';
import { REQUIRE_PERMISSION_KEY } from './decorators/require-permission.decorator.js';
import { MEMBER_ACCESS_KEY } from './decorators/require-member-access.decorator.js';
import { PermissionsGuard } from './permissions.guard.js';

describe('PermissionsGuard authenticated routes', () => {
  const getAllAndOverride = vi.fn();
  const findFirst = vi.fn();
  let user: { id: string; email: string; roleId: string } | undefined;
  const guard = new PermissionsGuard(
    { getAllAndOverride } as never,
    { rolePermission: { findFirst } } as never,
  );
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as ExecutionContext;

  beforeEach(() => {
    user = { id: 'user-id', email: 'owner@gym.test', roleId: 'role-id' };
    getAllAndOverride.mockReset();
    findFirst.mockReset();
  });

  function metadata(values: Record<string, unknown>) {
    getAllAndOverride.mockImplementation((key: string) => values[key]);
  }

  it('allows a signed-in user without reading permissions', async () => {
    metadata({ [AUTHENTICATED_KEY]: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('rejects an authenticated route with no user', async () => {
    user = undefined;
    metadata({ [AUTHENTICATED_KEY]: true });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('still rejects a route that declares neither public, authenticated, nor a permission', async () => {
    metadata({});
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('does not treat an authenticated route as public', async () => {
    metadata({ [IS_PUBLIC_KEY]: false, [AUTHENTICATED_KEY]: false });
    getAllAndOverride.mockImplementation((key: string) =>
      key === REQUIRE_PERMISSION_KEY ? undefined : false,
    );
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('PermissionsGuard staff access', () => {
  const getAllAndOverride = vi.fn();
  const findFirst = vi.fn();
  const findStaff = vi.fn();
  const findRole = vi.fn();
  const findGym = vi.fn();
  const findFeature = vi.fn();
  let user: { id: string; email: string; roleId: string } | undefined;
  const guard = new PermissionsGuard(
    { getAllAndOverride } as never,
    {
      rolePermission: { findFirst },
      staffMember: { findUnique: findStaff },
      role: { findUnique: findRole },
      gym: { findUnique: findGym },
      gymFeaturePermission: { findUnique: findFeature },
    } as never,
  );
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as ExecutionContext;

  beforeEach(() => {
    user = { id: 'user-id', email: 'ria@gym.test', roleId: 'role-id' };
    getAllAndOverride.mockReset();
    findFirst.mockReset();
    findStaff.mockReset();
    findRole.mockReset();
    findGym.mockReset();
    findFeature.mockReset();
    findRole.mockResolvedValue({ name: 'Super_Admin' });
    findFeature.mockResolvedValue({ enabled: true });
  });

  function metadata(values: Record<string, unknown>) {
    getAllAndOverride.mockImplementation((key: string) => values[key]);
  }

  it('allows a staff flag that is on and rejects one that is off', async () => {
    metadata({ [MEMBER_ACCESS_KEY]: 'view' });
    findStaff.mockResolvedValue({
      gymId: 'gym-id',
      canView: true,
      canCreate: false,
      canManage: false,
      disabledAt: null,
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    findStaff.mockResolvedValue({
      gymId: 'gym-id',
      canView: false,
      canCreate: true,
      canManage: true,
      disabledAt: null,
    });
    await expect(guard.canActivate(context)).rejects.toThrow('Permission is disabled');
  });

  it('rejects a disabled staff account even when the flag is on', async () => {
    metadata({ [MEMBER_ACCESS_KEY]: 'manage' });
    findStaff.mockResolvedValue({
      gymId: 'gym-id',
      canView: true,
      canCreate: true,
      canManage: true,
      disabledAt: new Date(),
    });
    await expect(guard.canActivate(context)).rejects.toThrow('Staff account is disabled');
    expect(findFirst).not.toHaveBeenCalled();
    expect(findFeature).not.toHaveBeenCalled();
  });

  it('rejects a staff member when the gym feature is off', async () => {
    metadata({ [MEMBER_ACCESS_KEY]: 'view' });
    findStaff.mockResolvedValue({
      gymId: 'gym-id',
      canView: true,
      canCreate: true,
      canManage: true,
      disabledAt: null,
    });
    findFeature.mockResolvedValue({ enabled: false });
    await expect(guard.canActivate(context)).rejects.toThrow('Permission is disabled');
  });

  it('uses manage_members for a caller who is not staff', async () => {
    metadata({ [MEMBER_ACCESS_KEY]: 'create' });
    findStaff.mockResolvedValue(null);
    findFirst.mockResolvedValue({ enabled: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    findFirst.mockResolvedValue({ enabled: false });
    await expect(guard.canActivate(context)).rejects.toThrow('Permission is disabled');
    expect(findFirst).toHaveBeenCalledWith({
      where: { roleId: 'role-id', permission: { name: 'manage_members' } },
    });
  });

  it('uses the gym row for an owner who already has a gym', async () => {
    metadata({ [REQUIRE_PERMISSION_KEY]: 'manage_members' });
    findRole.mockResolvedValue({ name: 'Gym_Owner' });
    findGym.mockResolvedValue({ id: 'gym-id' });
    findFeature.mockResolvedValue({ enabled: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findFirst).not.toHaveBeenCalled();
    findFeature.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toThrow('Permission is disabled');
  });

  it('keeps the role check for an owner who has no gym', async () => {
    metadata({ [REQUIRE_PERMISSION_KEY]: 'create_gym' });
    findRole.mockResolvedValue({ name: 'Gym_Owner' });
    findGym.mockResolvedValue(null);
    findFirst.mockResolvedValue({ enabled: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findFeature).not.toHaveBeenCalled();
  });

  it('does not let staff through an owner permission when the gym feature is on', async () => {
    metadata({ [REQUIRE_PERMISSION_KEY]: 'manage_staff' });
    findRole.mockResolvedValue({ name: 'Gym_Staff' });
    await expect(guard.canActivate(context)).rejects.toThrow('Permission is disabled');
    expect(findFeature).not.toHaveBeenCalled();
    expect(findFirst).not.toHaveBeenCalled();
  });
});
