import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym configuration', () => {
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

  it('stores branding, hours, a holiday, and blocks a branch past the plan limit', async () => {
    const owner = await activeGymOwner(platform, 'config-owner@gym.test');
    const saved = await request(server())
      .put('/gyms/me/configuration')
      .set(as(owner.token))
      .send({
        openingTime: '06:00',
        closingTime: '22:00',
        primaryColor: '#112233',
        facilities: ['Cardio'],
        policies: 'Wipe equipment after use.',
        settings: { shoe_rule: 'Required' },
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      gymId: owner.gymId,
      openingTime: '06:00',
      closingTime: '22:00',
      primaryColor: '#112233',
      facilities: ['Cardio'],
      settings: { shoe_rule: 'Required' },
      maxBranches: 0,
    });

    const withHoliday = await request(server())
      .post('/gyms/me/holidays')
      .set(as(owner.token))
      .send({ name: 'Republic Day', holidayOn: '2026-01-26' })
      .expect(201);
    expect(withHoliday.body.holidays[0]).toMatchObject({ name: 'Republic Day', holidayOn: '2026-01-26' });

    await request(server())
      .post('/gyms/me/branches')
      .set(as(owner.token))
      .send({ name: 'North', address: '2 Side Street' })
      .expect(409);
  }, 60_000);
});
