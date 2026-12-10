import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym owner administration', () => {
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

  it('creates, verifies, disables, locks, and maps a gym owner', async () => {
    const email = 'managed.owner@gym.test';
    const created = await request(server())
      .post('/users/owners')
      .set(as(admin))
      .send({ email, password: 'owner-password' })
      .expect(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      email,
      role: 'Gym_Owner',
    });
    expect(created.body).not.toHaveProperty('passwordHash');
    const id = created.body.id as string;

    await request(server())
      .post('/users/owners')
      .set(as(admin))
      .send({ email, password: 'owner-password' })
      .expect(409);

    const owners = await request(server())
      .get('/users/owners')
      .query({ q: 'managed.owner' })
      .set(as(admin))
      .expect(200);
    expect(owners.body.owners).toEqual([
      expect.objectContaining({
        id,
        email,
        disabledAt: null,
        lockedAt: null,
        organization: null,
      }),
    ]);

    await request(server())
      .post(`/users/${id}/verify`)
      .set(as(admin))
      .expect(409)
      .expect({ statusCode: 409, message: 'User contact is incomplete' });
    const edited = await request(server())
      .patch(`/users/${id}`)
      .set(as(admin))
      .send({ displayName: 'Ada Owner', contact: '555-0100' })
      .expect(200);
    expect(edited.body).toMatchObject({
      displayName: 'Ada Owner',
      contact: '555-0100',
    });
    const verified = await request(server())
      .post(`/users/${id}/verify`)
      .set(as(admin))
      .expect(200);
    expect(verified.body.verifiedAt).toEqual(expect.any(String));

    await request(server())
      .post(`/users/${id}/deactivate`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .post('/auth/sign-in')
      .send({ email, password: 'owner-password' })
      .expect(403)
      .expect({ statusCode: 403, message: 'Account is disabled' });
    await request(server())
      .post(`/users/${id}/activate`)
      .set(as(admin))
      .expect(200);

    const signedIn = await request(server())
      .post('/auth/sign-in')
      .send({ email, password: 'owner-password' })
      .expect(200);
    const token = signedIn.body.accessToken as string;
    const sessions = await request(server())
      .get(`/users/${id}/sessions`)
      .set(as(admin))
      .expect(200);
    expect(sessions.body.sessions).toHaveLength(1);
    const sessionId = sessions.body.sessions[0].id as string;
    await request(server())
      .post(`/users/${id}/sessions/${sessionId}/revoke`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .get('/users/owners')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);

    await request(server()).post(`/users/${id}/lock`).set(as(admin)).expect(200);
    await request(server())
      .post('/auth/sign-in')
      .send({ email, password: 'owner-password' })
      .expect(403)
      .expect({ statusCode: 403, message: 'Account is locked' });
    await request(server()).post(`/users/${id}/unlock`).set(as(admin)).expect(200);

    const reset = await request(server())
      .post(`/users/${id}/reset-access`)
      .set(as(admin));
    expect([200, 500]).toContain(reset.status);
    if (reset.status === 500) {
      expect(reset.body.message).toBe('Password reset email could not be sent');
    }

    const organization = await request(server())
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail: email,
        gymName: 'Managed Gym',
        address: '1 Main',
        contact: '555',
        timing: '9-5',
      })
      .expect(201);
    const second = await request(server())
      .post('/users/owners')
      .set(as(admin))
      .send({ email: 'second.owner@gym.test', password: 'owner-password' })
      .expect(201);
    const mapped = await request(server())
      .post(`/users/${second.body.id}/organization`)
      .set(as(admin))
      .send({ organizationId: organization.body.id })
      .expect(200);
    expect(mapped.body.organization).toMatchObject({
      id: organization.body.id,
      gymName: 'Managed Gym',
    });

    const logins = await request(server())
      .get(`/users/${id}/logins`)
      .set(as(admin))
      .expect(200);
    const results = logins.body.logins.map((row: { result: string }) => row.result);
    expect(results).toContain('disabled');
    expect(results).toContain('success');
    expect(results).toContain('locked');

    const history = await request(server())
      .get(`/users/${id}/history`)
      .set(as(admin))
      .expect(200);
    const actions = history.body.entries.map((row: { action: string }) => row.action);
    expect(actions).toContain('user_created');
    expect(actions).toContain('user_deactivated');
    expect(JSON.stringify(history.body)).not.toMatch(/password/i);

    const listed = await request(server()).get('/users').set(as(admin)).expect(200);
    expect(listed.body.users[0]).toEqual({
      email: expect.any(String),
      role: expect.any(String),
    });

    const ownerToken = (
      await request(server())
        .post('/auth/sign-in')
        .send({ email: 'second.owner@gym.test', password: 'owner-password' })
        .expect(200)
    ).body.accessToken as string;
    await request(server())
      .get('/users/owners')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    const adminUser = await platform.prisma.userAccount.findFirstOrThrow({
      where: { role: { name: 'Super_Admin' } },
    });
    await request(server())
      .post(`/users/${adminUser.id}/deactivate`)
      .set(as(admin))
      .expect(409)
      .expect({ statusCode: 409, message: 'You cannot change your own access' });
  });
});