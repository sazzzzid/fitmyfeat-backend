import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

const FEATURES_OFF = {
  customDomain: false,
  memberApp: false,
  crm: false,
  analytics: false,
};

describe('plan entitlement administration', () => {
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

  it('creates, edits, and deletes an unused plan', async () => {
    const created = await request(server())
      .post('/plans')
      .set(as(admin))
      .send({
        code: 'starter',
        name: 'Starter',
        priceMonthlyPaise: 1000,
        trialDays: 7,
        featureFlags: ['attendance'],
        features: { crm: true, analytics: true },
        maxMembers: 50,
        maxStaff: 2,
        maxBranches: 1,
        maxStorageBytes: 1024,
        billingInterval: 'yearly',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      code: 'starter',
      billingInterval: 'yearly',
      maxStorageBytes: 1024,
      features: { ...FEATURES_OFF, crm: true, analytics: true },
    });
    expect(created.body.featureFlags).toEqual(
      expect.arrayContaining(['attendance', 'crm', 'analytics']),
    );

    const edited = await request(server())
      .patch('/plans/starter')
      .set(as(admin))
      .send({ billingInterval: 'quarterly', features: { customDomain: true, crm: false } })
      .expect(200);
    expect(edited.body.billingInterval).toBe('quarterly');
    expect(edited.body.features.customDomain).toBe(true);
    expect(edited.body.features.crm).toBe(false);
    expect(edited.body.features.analytics).toBe(true);

    await request(server()).delete('/plans/starter').set(as(admin)).expect(200);
    await request(server()).delete('/plans/missing').set(as(admin)).expect(404);
    await request(server())
      .post('/plans')
      .set(as(admin))
      .send({
        code: 'starter',
        name: 'Starter',
        priceMonthlyPaise: 1000,
        trialDays: 0,
        featureFlags: [],
        maxMembers: 1,
        maxStaff: 1,
        maxBranches: 1,
        billingInterval: 'weekly',
      })
      .expect(400);
  }, 60_000);

  it('assigns, changes, suspends, and records history without a charge', async () => {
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
        maxStorageBytes: 2048,
        billingInterval: 'monthly',
        isActive: true,
      })
      .expect(200);
    await request(server())
      .patch('/plans/pro')
      .set(as(admin))
      .send({
        name: 'Pro',
        priceMonthlyPaise: 149_900,
        trialDays: 14,
        featureFlags: [],
        features: { memberApp: true },
        maxMembers: 500,
        maxStaff: 10,
        maxBranches: 3,
        billingInterval: 'yearly',
        isActive: true,
      })
      .expect(200);

    const { token, gymId } = await activeGymOwner(platform, 'plans@gym.test');
    const assigned = await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(admin))
      .send({ planCode: 'basic' })
      .expect(201);
    expect(assigned.body).toMatchObject({
      status: 'active',
      planCode: 'basic',
      billingInterval: 'monthly',
      maxStorageBytes: 2048,
      priceMonthlyPaise: 49_900,
    });
    expect(await platform.prisma.platformCharge.count()).toBe(0);

    const upgraded = await request(server())
      .post(`/organizations/${gymId}/subscription/change`)
      .set(as(admin))
      .send({ planCode: 'pro' })
      .expect(200);
    expect(upgraded.body.change).toBe('upgrade');
    expect(upgraded.body.subscription).toMatchObject({
      status: 'active',
      planCode: 'pro',
      billingInterval: 'yearly',
      features: { ...FEATURES_OFF, memberApp: true },
    });

    const downgraded = await request(server())
      .post(`/organizations/${gymId}/subscription/change`)
      .set(as(admin))
      .send({ planCode: 'basic' })
      .expect(200);
    expect(downgraded.body.change).toBe('downgrade');
    expect(await platform.prisma.platformCharge.count()).toBe(0);

    const suspended = await request(server())
      .post(`/organizations/${gymId}/subscription/suspend`)
      .set(as(admin))
      .expect(200);
    expect(suspended.body.status).toBe('suspended');
    const entitlements = await request(server())
      .get('/subscriptions/me/entitlements')
      .set(as(token))
      .expect(200);
    expect(entitlements.body).toMatchObject({ plan: null, maxBranches: 0 });

    const resumed = await request(server())
      .post(`/organizations/${gymId}/subscription/resume`)
      .set(as(admin))
      .expect(200);
    expect(resumed.body.status).toBe('active');

    await request(server()).delete('/plans/pro').set(as(admin)).expect(409);

    const history = await request(server())
      .get(`/organizations/${gymId}/subscriptions`)
      .set(as(admin))
      .expect(200);
    expect(history.body.subscriptions.map((row: { planCode: string }) => row.planCode)).toEqual([
      'basic',
      'pro',
      'basic',
    ]);
    expect(history.body.subscriptions[0].status).toBe('active');
    expect(JSON.stringify(history.body)).not.toContain('platformCharge');

    await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(token))
      .send({ planCode: 'basic' })
      .expect(403);
  }, 60_000);

  it('starts an admin trial and rejects a second one', async () => {
    await request(server())
      .patch('/plans/pro')
      .set(as(admin))
      .send({
        name: 'Pro',
        priceMonthlyPaise: 149_900,
        trialDays: 14,
        featureFlags: [],
        maxMembers: 500,
        maxStaff: 10,
        maxBranches: 1,
        isActive: true,
      })
      .expect(200);
    const { gymId } = await activeGymOwner(platform, 'trial@gym.test');
    const trial = await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(admin))
      .send({ planCode: 'pro', trial: true })
      .expect(201);
    expect(trial.body.status).toBe('trialing');
    expect(await platform.prisma.platformCharge.count()).toBe(0);
    await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(admin))
      .send({ planCode: 'pro', trial: true })
      .expect(409);
  }, 60_000);
});
