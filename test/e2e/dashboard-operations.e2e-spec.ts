import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { resetPlatformTelemetry } from '../../src/infrastructure/telemetry/platform-telemetry.js';
import { GYM_LOGO_DIRECTORY } from '../../src/gym/profile/gym-logo.js';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('super admin operations dashboard', () => {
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

  it('reports an empty platform without revenue and keeps the four dashboard counts', async () => {
    resetPlatformTelemetry();
    const operations = await request(server())
      .get('/dashboard/operations')
      .set(as(admin))
      .expect(200);
    expect(operations.body).toMatchObject({
      totalGyms: 0,
      activeGyms: 0,
      inactiveGyms: 0,
      suspendedGyms: 0,
      archivedGyms: 0,
      newRegistrations: 0,
      totalMembers: 0,
      totalGymOwners: 0,
      totalStaffUsers: 0,
      subscriptionDistribution: {
        none: 0,
        plans: [
          { code: 'basic', gymCount: 0 },
          { code: 'enterprise', gymCount: 0 },
          { code: 'pro', gymCount: 0 },
        ],
      },
      featureUsage: {
        members: 0,
        staff: 0,
        memberships: 0,
        expenses: 0,
        messages: 0,
        subscriptions: 0,
      },
      systemHealth: { api: 'up', database: 'up' },
    });
    const again = await request(server())
      .get('/dashboard/operations')
      .set(as(admin))
      .expect(200);
    expect(again.body.apiUsage.scope).toBe('process');
    expect(again.body.apiUsage.totalRequests).toBe(
      operations.body.apiUsage.totalRequests + 1,
    );
    expect(operations.body.errorMonitoring.recent).toEqual([]);
    expect(operations.body.recentActivities).toEqual([]);
    expect(JSON.stringify(operations.body)).not.toMatch(
      /revenue|attendance|commission|Paise|invoice/i,
    );

    const dashboard = await request(server())
      .get('/dashboard')
      .set(as(admin))
      .expect(200);
    expect(Object.keys(dashboard.body)).toEqual([
      'userCount',
      'setupInProgressCount',
      'pendingCount',
      'activeCount',
    ]);

    await request(server())
      .get('/dashboard/operations')
      .expect(401)
      .expect({ statusCode: 401, message: 'Authenticated_Session is required' });
  });

  it('counts one active gym, its plan, member, staff, and logo bytes', async () => {
    await request(server())
      .patch('/plans/basic')
      .set(as(admin))
      .send({
        name: 'Basic',
        priceMonthlyPaise: 10_000,
        trialDays: 0,
        featureFlags: [],
        maxMembers: 20,
        maxStaff: 5,
        maxBranches: 1,
        isActive: true,
      })
      .expect(200);
    const owner = await activeGymOwner(platform, 'ops.owner@gym.test');
    const pending = await request(server())
      .post('/subscriptions/me/plan-request')
      .set(as(owner.token))
      .send({ planCode: 'basic' })
      .expect(201);
    await request(server())
      .post(`/subscriptions/${pending.body.id}/mark-paid`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .post('/membership-products')
      .set(as(owner.token))
      .send({ name: 'Monthly', price: 10, durationDays: 30 })
      .expect(201);
    await postMember(server(), owner.token, { fullName: 'Ann Zee', contact: '111222' }).expect(201);
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'ria.ops@gym.test',
        password: 'staff-password',
        fullName: 'Ria Sen',
        title: 'reception',
        template: 'Staff',
      })
      .expect(201);

    const operations = await request(server())
      .get('/dashboard/operations')
      .set(as(admin))
      .expect(200);
    expect(operations.body).toMatchObject({
      totalGyms: 1,
      activeGyms: 1,
      inactiveGyms: 0,
      suspendedGyms: 0,
      archivedGyms: 0,
      newRegistrations: 1,
      totalMembers: 1,
      totalGymOwners: 1,
      totalStaffUsers: 1,
      featureUsage: {
        members: 1,
        staff: 1,
        memberships: 0,
        expenses: 0,
        messages: 0,
        subscriptions: 1,
      },
    });
    expect(operations.body.subscriptionDistribution.none).toBe(0);
    expect(operations.body.subscriptionDistribution.plans).toContainEqual({
      code: 'basic',
      gymCount: 1,
    });
    const storage = await logoDirectoryUsage();
    expect(operations.body.storageUsage).toEqual(storage);
    expect(operations.body.recentActivities.length).toBeGreaterThan(0);
    expect(operations.body.recentActivities[0]).not.toHaveProperty('detail');
    expect(operations.body.recentActivities[0]).not.toHaveProperty('actorEmail');
    expect(JSON.stringify(operations.body)).not.toMatch(/Paise|revenue|commission/);

    await request(server())
      .get('/dashboard/operations')
      .set(as(owner.token))
      .expect(403)
      .expect({ statusCode: 403, message: 'Permission is disabled' });
  });
});

async function logoDirectoryUsage(): Promise<{ bytes: number; fileCount: number }> {
  const names = await readdir(GYM_LOGO_DIRECTORY);
  let bytes = 0;
  let fileCount = 0;
  for (const name of names) {
    const info = await stat(join(GYM_LOGO_DIRECTORY, name));
    if (!info.isFile()) {
      continue;
    }
    bytes += info.size;
    fileCount += 1;
  }
  return { bytes, fileCount };
}
