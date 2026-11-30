import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from './helpers/gym-platform.js';

const MODULE_CODES = [
  'owner_dashboard',
  'member_management',
  'attendance',
  'member_app',
  'gym_website',
  'trainer_portal',
  'crm',
  'whatsapp_automation',
  'advanced_analytics',
  'multi_branch',
];

describe('platform module administration', () => {
  let platform: GymPlatform;
  let admin: string;

  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
    admin = await adminToken(platform.app);
  });

  afterAll(async () => {
    await platform.app.close();
  });

  it('seeds the module catalog inactive and configures plan access', async () => {
    const catalog = await request(server()).get('/modules').set(as(admin)).expect(200);
    expect(catalog.body.modules.map((module: { code: string }) => module.code)).toEqual(
      MODULE_CODES,
    );
    expect(catalog.body.modules.every((module: { isActive: boolean }) => !module.isActive)).toBe(
      true,
    );

    const activated = await request(server())
      .patch('/modules/attendance')
      .set(as(admin))
      .send({ isActive: true })
      .expect(200);
    expect(activated.body).toMatchObject({ code: 'attendance', isActive: true, rollout: 'general' });

    const granted = await request(server())
      .put('/modules/attendance/plans/basic')
      .set(as(admin))
      .send({ enabled: true, usageLimit: 100 })
      .expect(200);
    expect(granted.body).toEqual({ code: 'basic', enabled: true, usageLimit: 100 });

    await request(server())
      .put('/modules/attendance/plans/basic')
      .set(as(admin))
      .send({ usageLimit: -1 })
      .expect(400);
    await request(server()).patch('/modules/missing').set(as(admin)).send({ isActive: true }).expect(404);
  }, 60_000);

  it('resolves plan access, exceptions, and beta rollout', async () => {
    await request(server())
      .patch('/plans/basic')
      .set(as(admin))
      .send({
        name: 'Basic',
        priceMonthlyPaise: 49_900,
        trialDays: 0,
        featureFlags: [],
        maxMembers: 100,
        maxStaff: 2,
        maxBranches: 1,
        isActive: true,
      })
      .expect(200);
    await request(server())
      .patch('/modules/attendance')
      .set(as(admin))
      .send({ isActive: true, rollout: 'general' })
      .expect(200);
    await request(server())
      .patch('/modules/member_app')
      .set(as(admin))
      .send({ isActive: true, rollout: 'beta' })
      .expect(200);
    await request(server())
      .put('/modules/attendance/plans/basic')
      .set(as(admin))
      .send({ enabled: true, usageLimit: 100 })
      .expect(200);
    await request(server())
      .put('/modules/member_app/plans/basic')
      .set(as(admin))
      .send({ enabled: true })
      .expect(200);

    const { token, gymId } = await activeGymOwner(platform, 'modules@gym.test');
    await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(admin))
      .send({ planCode: 'basic' })
      .expect(201);

    const access = await request(server())
      .get(`/organizations/${gymId}/modules`)
      .set(as(admin))
      .expect(200);
    expect(access.body.plan).toEqual({ code: 'basic', name: 'Basic' });
    const attendance = access.body.modules.find(
      (module: { code: string }) => module.code === 'attendance',
    );
    const memberApp = access.body.modules.find(
      (module: { code: string }) => module.code === 'member_app',
    );
    expect(attendance).toMatchObject({ granted: true, usageLimit: 100, source: 'plan' });
    expect(memberApp).toMatchObject({ granted: false, source: 'none' });

    await request(server())
      .put(`/organizations/${gymId}/modules/attendance`)
      .set(as(admin))
      .send({ effect: 'deny' })
      .expect(200);
    const denied = await request(server())
      .get(`/organizations/${gymId}/modules`)
      .set(as(admin))
      .expect(200);
    expect(
      denied.body.modules.find((module: { code: string }) => module.code === 'attendance'),
    ).toMatchObject({ granted: false, source: 'exception' });

    await request(server())
      .delete(`/organizations/${gymId}/modules/attendance`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .put(`/organizations/${gymId}/modules/member_app`)
      .set(as(admin))
      .send({ effect: 'beta', usageLimit: 3 })
      .expect(200);
    const beta = await request(server())
      .get(`/organizations/${gymId}/modules`)
      .set(as(admin))
      .expect(200);
    expect(
      beta.body.modules.find((module: { code: string }) => module.code === 'member_app'),
    ).toMatchObject({ granted: true, usageLimit: 3, source: 'beta' });

    await request(server())
      .patch('/modules/attendance')
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    const deactivated = await request(server())
      .get(`/organizations/${gymId}/modules`)
      .set(as(admin))
      .expect(200);
    expect(
      deactivated.body.modules.find((module: { code: string }) => module.code === 'attendance')
        .granted,
    ).toBe(false);

    await request(server())
      .get(`/organizations/${gymId}/modules`)
      .set(as(token))
      .expect(403);
  }, 60_000);
});
