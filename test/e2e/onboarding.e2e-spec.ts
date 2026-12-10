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

describe('saas onboarding', () => {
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

  it('shows the first incomplete stage for a gym and an owner without a gym', async () => {
    const owner = await activeGymOwner(platform, 'onboard-owner@gym.test');
    await request(server()).post('/auth/register').send({ email: 'waiting@gym.test', password: 'owner-password' }).expect(201);
    await request(server()).get('/onboarding').set(as(owner.token)).expect(403);

    const list = await request(server()).get('/onboarding').query({ complete: 'false' }).set(as(admin)).expect(200);
    const gym = list.body.gyms.find((row: { gymId: string }) => row.gymId === owner.gymId);
    expect(gym.stage).toBe('plan');
    expect(gym.complete).toBe(false);
    expect(gym.steps.map((step: { code: string }) => step.code)).toEqual([
      'registration',
      'organization',
      'owner',
      'plan',
      'features',
      'subdomain',
      'login',
      'setup',
      'active',
    ]);
    expect(list.body.unassignedOwners.map((row: { email: string }) => row.email)).toContain('waiting@gym.test');
    expect(list.body.summary.incomplete).toBeGreaterThan(0);

    const one = await request(server()).get(`/onboarding/${owner.gymId}`).set(as(admin)).expect(200);
    expect(one.body.stage).toBe('plan');
  }, 60_000);
});
