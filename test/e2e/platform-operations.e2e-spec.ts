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

describe('technical operations', () => {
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

  it('reports process health without a cache or a queue', async () => {
    const { token } = await activeGymOwner(platform, 'ops-owner@gym.test');
    await request(server()).get('/operations/monitoring').set(as(token)).expect(403);
    const body = await request(server()).get('/operations/monitoring').set(as(admin)).expect(200);
    expect(body.body.api.status).toBe('up');
    expect(body.body.server.memory.totalBytes).toBeGreaterThan(0);
    expect(body.body.database.status).toBe('up');
    expect(body.body.redis.status).toBe('not_configured');
    expect(body.body.queue).toMatchObject({ driver: 'none', waiting: 0 });
    expect(body.body.storage.driver).toBe('local');
    expect(body.body.jobs[0]).toMatchObject({ code: 'daily_reminders', schedule: '0 0 * * *' });
    expect(body.body.environment.runtimeEnvironment).toEqual(expect.any(String));
  }, 60_000);

  it('records backups, restores, deployments, incidents, and client logs', async () => {
    const backup = await request(server())
      .post('/operations/backups')
      .set(as(admin))
      .send({ label: 'Nightly snapshot', status: 'verified' })
      .expect(201);
    await request(server())
      .post('/operations/restores')
      .set(as(admin))
      .send({ backupId: backup.body.id, confirmation: 'yes' })
      .expect(400);
    const restore = await request(server())
      .post('/operations/restores')
      .set(as(admin))
      .send({ backupId: backup.body.id, confirmation: 'RESTORE', note: 'Reviewed' })
      .expect(201);
    expect(restore.body.executed).toBe(false);
    const completed = await request(server())
      .post(`/operations/restores/${restore.body.id}/complete`)
      .set(as(admin))
      .expect(200);
    expect(completed.body).toMatchObject({ status: 'completed', executed: false });

    const deployment = await request(server())
      .post('/operations/deployments')
      .set(as(admin))
      .send({ environmentLabel: 'production', version: '2026.11.29' })
      .expect(201);
    expect(deployment.body.deployed).toBe(false);

    const incident = await request(server())
      .post('/operations/incidents')
      .set(as(admin))
      .send({ title: 'API latency', severity: 'minor', summary: 'Sign-in was slow' })
      .expect(201);
    const resolved = await request(server())
      .post(`/operations/incidents/${incident.body.id}/resolve`)
      .set(as(admin))
      .expect(200);
    expect(resolved.body.status).toBe('resolved');

    await request(server())
      .post('/operations/logs')
      .set(as(admin))
      .send({ level: 'error', message: 'Settings page failed', path: '/settings' })
      .expect(201);
    const logs = await request(server()).get('/operations/logs').set(as(admin)).expect(200);
    expect(logs.body.frontend[0].message).toBe('Settings page failed');
    const security = await request(server()).get('/operations/security').set(as(admin)).expect(200);
    expect(security.body.windowHours).toBe(24);
  }, 60_000);
});
