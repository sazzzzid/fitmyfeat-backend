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

describe('audit and security', () => {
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

  it('reads support, sign-in, session, and data-access records', async () => {
    const owner = await activeGymOwner(platform, 'audit-owner@gym.test');
    await request(server()).get('/audit/logs').set(as(owner.token)).expect(403);
    const me = await request(server()).get('/auth/me').set(as(admin)).expect(200);

    await request(server())
      .post('/support/tickets')
      .set(as(admin))
      .send({ gymId: owner.gymId, subject: 'Access review', body: 'Confirm the owner' })
      .expect(201);
    const support = await request(server())
      .get('/audit/logs')
      .query({ category: 'support' })
      .set(as(admin))
      .expect(200);
    expect(support.body.entries[0].action).toBe('support_opened');

    await request(server())
      .post('/auth/sign-in')
      .send({ email: 'audit-owner@gym.test', password: 'wrong-password' })
      .expect(401);
    const failed = await request(server())
      .get('/audit/logins')
      .query({ result: 'invalid_credentials' })
      .set(as(admin))
      .expect(200);
    expect(failed.body.logins[0]).toMatchObject({
      result: 'invalid_credentials',
      email: 'audit-owner@gym.test',
    });
    expect(JSON.stringify(failed.body)).not.toContain('passwordHash');

    const activity = await request(server())
      .get(`/audit/organizations/${owner.gymId}/activity`)
      .set(as(admin))
      .expect(200);
    expect(Array.isArray(activity.body.entries)).toBe(true);
    const viewed = await request(server()).get('/audit/data-access').set(as(admin)).expect(200);
    expect(viewed.body.records[0]).toMatchObject({
      resourceType: 'organization',
      resourceId: owner.gymId,
      action: 'view',
    });

    const sessions = await request(server()).get('/audit/sessions').set(as(admin)).expect(200);
    const open = sessions.body.sessions.find(
      (session: { email: string; revokedAt: string | null }) =>
        session.email === 'audit-owner@gym.test' && session.revokedAt === null,
    );
    const revoked = await request(server())
      .post(`/audit/sessions/${open.id}/revoke`)
      .set(as(admin))
      .expect(200);
    expect(revoked.body.revoked).toBe(true);
    const actions = await request(server()).get('/audit/logs').set(as(admin)).expect(200);
    expect(actions.body.entries.some((entry: { action: string }) => entry.action === 'session_revoked')).toBe(
      true,
    );

    const access = await request(server()).get('/audit/api-access').set(as(admin)).expect(200);
    expect(access.body.scope).toBe('process');
    expect(access.body.entries.length).toBeGreaterThan(0);
    expect(JSON.stringify(access.body)).not.toContain('wrong-password');

    await request(server()).get(`/audit/users/${me.body.id}/logins`).set(as(admin)).expect(200);
    await request(server()).get('/audit/alerts').set(as(admin)).expect(200);
  }, 60_000);
});
