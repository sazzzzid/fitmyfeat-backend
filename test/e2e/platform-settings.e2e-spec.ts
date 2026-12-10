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

describe('platform configuration', () => {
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

  it('stores platform settings without a provider secret', async () => {
    const saved = await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({
        platformName: 'FitMyFeat',
        environmentLabel: 'staging',
        emailProvider: 'resend',
        emailFrom: 'mail@your.com',
        smsProvider: 'none',
        locale: 'en',
        timeZone: 'Asia/Kolkata',
        brandName: 'FitMyFeat',
        primaryColor: '#112233',
        sessionMinutes: 45,
        otpEnabled: true,
        otpLength: 6,
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      platformName: 'FitMyFeat',
      environmentLabel: 'staging',
      emailProvider: 'resend',
      emailFrom: 'mail@your.com',
      sessionMinutes: 45,
      otpEnabled: true,
      primaryColor: '#112233',
      accessTokenMinutes: 60,
    });
    expect(saved.body.resendApiKey).toBeUndefined();
    expect(typeof saved.body.emailSecretConfigured).toBe('boolean');
    expect(typeof saved.body.runtimeEnvironment).toBe('string');

    await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({ timeZone: 'Not/AZone' })
      .expect(400);
  }, 60_000);

  it('closes registration and opens maintenance for everyone except Super Admin', async () => {
    const { token } = await activeGymOwner(platform, 'config@gym.test');
    await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({ allowRegistration: false, maintenance: true, maintenanceMessage: 'Down for setup' })
      .expect(200);

    await request(server())
      .post('/auth/register')
      .send({ email: 'new-owner@gym.test', password: 'correct-horse' })
      .expect(503);

    await request(server()).get('/gyms/me').set(as(token)).expect(503);
    const during = await request(server()).get('/platform-settings').set(as(admin)).expect(200);
    expect(during.body.maintenance).toBe(true);

    await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({ maintenance: false, allowRegistration: false })
      .expect(200);
    await request(server()).get('/gyms/me').set(as(token)).expect(200);
    await request(server())
      .post('/auth/register')
      .send({ email: 'new-owner@gym.test', password: 'correct-horse' })
      .expect(403);
  }, 60_000);
});