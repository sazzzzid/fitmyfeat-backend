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

describe('gym owner overview', () => {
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

  it('returns one active gym summary and leaves the platform dashboard unchanged', async () => {
    const owner = await activeGymOwner(platform, 'overview-owner@gym.test');
    await request(server()).get('/gym/overview').set(as(admin)).expect(403);
    const body = await request(server()).get('/gym/overview').set(as(owner.token)).expect(200);
    expect(body.body).toMatchObject({
      gymId: owner.gymId,
      activeMembers: 0,
      inactiveMembers: 0,
      attendance: { recorded: true, today: 0 },
      leads: { recorded: true, enquiries: 0, conversions: 0 },
      renewals: { thisMonth: 0, last30Days: 0 },
    });
    expect(body.body).not.toHaveProperty('classes');
    expect(body.body.trainers.staffCount).toBe(0);
    expect(JSON.stringify(body.body)).not.toContain('Paise');
    const platformDashboard = await request(server()).get('/dashboard').set(as(admin)).expect(200);
    expect(platformDashboard.body).toEqual({
      userCount: expect.any(Number),
      setupInProgressCount: expect.any(Number),
      pendingCount: expect.any(Number),
      activeCount: expect.any(Number),
    });
    expect(Object.keys(platformDashboard.body)).toHaveLength(4);
  }, 60_000);
});
