import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym reports', () => {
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
    await platform.app.close();
  });

  it('returns the current gym counts without payment amounts', async () => {
    const owner = await activeGymOwner(platform, 'report-owner@gym.test');
    const admin = await adminToken(platform.app);
    await request(server()).get('/reports').set(as(admin)).expect(403);
    const plan = await platform.prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } });
    await platform.prisma.subscription.create({
      data: {
        gymId: owner.gymId,
        planId: plan.id,
        status: 'active',
        planName: plan.name,
        priceMonthlyPaise: 100,
        featureFlags: [],
        maxMembers: null,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    const body = await request(server()).get('/reports').set(as(owner.token)).expect(200);
    expect(body.body.members).toEqual({ total: 1, active: 0, inactive: 1, left: 0 });
    expect(body.body.attendance.recorded).toBe(true);
    expect(body.body.leads).toMatchObject({ recorded: true, enquiries: 0, conversions: 0, conversionPercent: 0 });
    expect(body.body).not.toHaveProperty('classes');
    expect(body.body.retention).toEqual({ total: 1, retained: 1, left: 0, retentionPercent: 100 });
    expect(body.body.branches.unassigned).toEqual({ members: 1, activeMembers: 0 });
    expect(JSON.stringify(body.body)).not.toContain('Paise');
  }, 60_000);
});
