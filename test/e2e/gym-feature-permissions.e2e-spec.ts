import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { GYM_FEATURE_PERMISSIONS } from '../../src/platform/access-control/permissions.js';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym feature permissions', () => {
  let platform: GymPlatform;
  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
  });

  afterAll(async () => {
    await platform?.app.close();
  });

  it('keeps each gym separate and records only a real change', async () => {
    const admin = await adminToken(platform.app);
    const gymA = await activeGymOwner(platform, 'gym-a@gym.test', undefined, {
      features: 'none',
    });
    const gymB = await activeGymOwner(platform, 'gym-b@gym.test', undefined, {
      features: 'none',
    });

    const listed = await request(server())
      .get(`/admin/gyms/${gymA.gymId}/permissions`)
      .set(as(admin))
      .expect(200);
    expect(
      listed.body.permissions.map(
        (row: { permission: string }) => row.permission,
      ),
    ).toEqual([...GYM_FEATURE_PERMISSIONS]);
    const enabled = listed.body.permissions
      .filter((row: { enabled: boolean }) => row.enabled)
      .map((row: { permission: string }) => row.permission);
    expect(enabled).toEqual([]);

    const unchanged = await request(server())
      .patch(`/admin/gyms/${gymA.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: false })
      .expect(200);
    expect(unchanged.body).toEqual({
      gymId: gymA.gymId,
      permission: 'manage_members',
      enabled: false,
    });
    expect(
      await platform.prisma.auditLog.count({
        where: { gymId: gymA.gymId, action: 'gym_feature_permission_changed' },
      }),
    ).toBe(0);

    await request(server())
      .patch(`/admin/gyms/${gymA.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: true })
      .expect(200);

    const history = await request(server())
      .get(`/admin/gyms/${gymA.gymId}/permissions/audit`)
      .set(as(admin))
      .expect(200);
    expect(history.body.entries).toEqual([
      expect.objectContaining({
        gymId: gymA.gymId,
        action: 'gym_feature_permission_changed',
        permission: 'manage_members',
        oldValue: false,
        newValue: true,
      }),
    ]);
    const otherGym = await request(server())
      .get(`/admin/gyms/${gymB.gymId}/permissions/audit`)
      .set(as(admin))
      .expect(200);
    expect(otherGym.body.entries).toEqual([]);

    await request(server()).get('/members').set(as(gymA.token)).expect(200);
    await request(server()).get('/members').set(as(gymB.token)).expect(403);

    const ownerRole = await platform.prisma.role.findUniqueOrThrow({
      where: { name: 'Gym_Owner' },
      include: { permissions: { include: { permission: true } } },
    });
    expect(
      ownerRole.permissions.find(
        (row) => row.permission.name === 'manage_members',
      )?.enabled,
    ).toBe(true);

    const me = await request(server())
      .get('/auth/me')
      .set(as(gymA.token))
      .expect(200);
    expect(me.body.permissions).toContain('manage_members');
    expect(me.body.permissions).not.toContain('manage_staff');
    expect(me.body.permissions).not.toContain('membership_plans');
    expect(me.body.permissions).not.toContain('attendance');
    const otherMe = await request(server())
      .get('/auth/me')
      .set(as(gymB.token))
      .expect(200);
    expect(otherMe.body.permissions).not.toContain('manage_members');

    await request(server())
      .patch(`/admin/gyms/${gymA.gymId}/permissions`)
      .set(as(gymA.token))
      .send({ permission: 'manage_members', enabled: true })
      .expect(403);
    await request(server())
      .patch(`/admin/gyms/${gymA.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'not_a_permission', enabled: false })
      .expect(400);
    await request(server())
      .get('/admin/gyms/00000000-0000-4000-8000-000000000000/permissions')
      .set(as(admin))
      .expect(404);

    await request(server())
      .get('/admin/gyms/not-a-uuid/permissions')
      .set(as(admin))
      .expect(404);
    await platform.prisma.gymFeaturePermission.deleteMany({
      where: { gymId: gymB.gymId },
    });
    const missing = await request(server())
      .get(`/admin/gyms/${gymB.gymId}/permissions`)
      .set(as(admin))
      .expect(409);
    expect(missing.body.message).toBe('Gym permissions are not initialized');

    const roles = await request(server())
      .get('/roles')
      .set(as(admin))
      .expect(200);
    expect(
      roles.body.roles.some(
        (role: { name: string }) => role.name === 'Gym_Owner',
      ),
    ).toBe(true);
    await request(server()).get('/role-templates').set(as(admin)).expect(200);
    const signedIn = await request(server())
      .post('/auth/sign-in')
      .send({ email: 'gym-a@gym.test', password: 'owner-password' })
      .expect(200);
    expect(signedIn.body).toEqual({ accessToken: expect.any(String) });
  });

  it('blocks staff by the gym feature and by the staff flag, without changing the flag', async () => {
    const admin = await adminToken(platform.app);
    const owner = await activeGymOwner(
      platform,
      'staff-gym@gym.test',
      undefined,
      { features: 'none' },
    );
    const plan = await platform.prisma.plan.findUniqueOrThrow({
      where: { code: 'pro' },
    });
    await platform.prisma.subscription.create({
      data: {
        gymId: owner.gymId,
        planId: plan.id,
        status: 'active',
        planName: plan.name,
        priceMonthlyPaise: 100,
        featureFlags: [],
        maxMembers: null,
        maxStaff: null,
        maxBranches: null,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    await request(server())
      .patch(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_staff', enabled: true })
      .expect(200);
    await request(server())
      .patch(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: true })
      .expect(200);
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'viewer@gym.test',
        password: 'staff-password',
        fullName: 'View Only',
        title: 'reception',
        template: 'Staff',
      })
      .expect(201);
    const staffToken = await signIn(
      platform.app,
      'viewer@gym.test',
      'staff-password',
    );
    await request(server()).get('/members').set(as(staffToken)).expect(200);

    await request(server())
      .patch(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: false })
      .expect(200);
    await request(server()).get('/members').set(as(staffToken)).expect(403);
    const stored = await platform.prisma.staffMember.findFirstOrThrow({
      where: { user: { email: 'viewer@gym.test' } },
    });
    expect(stored.canView).toBe(true);

    await request(server())
      .patch(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: true })
      .expect(200);
    await request(server())
      .patch(`/staff/${stored.id}`)
      .set(as(owner.token))
      .send({ view: false })
      .expect(200);
    await request(server()).get('/members').set(as(staffToken)).expect(403);
    await request(server())
      .get(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(staffToken))
      .expect(403);

    await request(server())
      .post('/auth/register')
      .send({ email: 'platform@gym.test', password: 'platform-password' })
      .expect(201);
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: 'platform@gym.test', roleName: 'Platform_Admin' })
      .expect(200);
    const platformToken = await signIn(
      platform.app,
      'platform@gym.test',
      'platform-password',
    );
    await request(server())
      .get(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(platformToken))
      .expect(403);
  });

  it('still creates the first gym from the role and keeps the later gym errors', async () => {
    const serverHttp = server();
    await request(serverHttp)
      .post('/auth/register')
      .send({ email: 'new-owner@gym.test', password: 'owner-password' })
      .expect(201);
    const token = await signIn(
      platform.app,
      'new-owner@gym.test',
      'owner-password',
    );
    const created = await request(serverHttp)
      .post('/gyms')
      .set(as(token))
      .expect(201);
    expect(
      await platform.prisma.gymFeaturePermission.count({
        where: { gymId: created.body.id },
      }),
    ).toBe(GYM_FEATURE_PERMISSIONS.length);

    const second = await request(serverHttp)
      .post('/gyms')
      .set(as(token))
      .expect(409);
    expect(second.body.message).toBe('Gym already exists');

    const owner = await activeGymOwner(
      platform,
      'locked-owner@gym.test',
      undefined,
      { features: 'none' },
    );
    const locked = await request(serverHttp)
      .patch('/gyms/me/profile')
      .set(as(owner.token))
      .send({ gymName: 'Renamed' })
      .expect(409);
    expect(locked.body.message).toBe(
      'Gym profile and basic setup cannot be changed while status is pending or active',
    );

    const admin = await adminToken(platform.app);
    await request(serverHttp)
      .post('/auth/register')
      .send({ email: 'org-owner@gym.test', password: 'owner-password' })
      .expect(201);
    const organization = await request(serverHttp)
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail: 'org-owner@gym.test',
        gymName: 'North Gym',
        address: '2 Main Street',
        contact: '555-0199',
        timing: '07:00-21:00',
      })
      .expect(201);
    expect(
      await platform.prisma.gymFeaturePermission.count({
        where: { gymId: organization.body.id },
      }),
    ).toBe(GYM_FEATURE_PERMISSIONS.length);
  });
});
