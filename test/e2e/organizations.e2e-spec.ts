import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  enableAllGymFeatures,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';
import { TINY_PNG } from '../helpers/tiny-png.js';

describe('organization management', () => {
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

  it('onboards, verifies, restricts, archives, and reassigns an organization', async () => {
    const ownerEmail = 'org.owner@gym.test';
    const nextEmail = 'next.owner@gym.test';
    await request(server())
      .post('/auth/register')
      .send({ email: ownerEmail, password: 'owner-password' })
      .expect(201);
    await request(server())
      .post('/auth/register')
      .send({ email: nextEmail, password: 'owner-password' })
      .expect(201);
    const owner = await signIn(platform.app, ownerEmail, 'owner-password');

    await request(server())
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail: process.env.SUPER_ADMIN_EMAIL,
        gymName: 'Nope',
        address: '1 Main',
        contact: '555',
        timing: '9-5',
      })
      .expect(409)
      .expect({ statusCode: 409, message: 'Owner account is required' });

    const created = await request(server())
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail,
        gymName: 'Iron Works',
        address: '1 Main Street',
        contact: '555-0100',
        timing: '06:00-22:00',
      })
      .expect(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({
      status: 'setup_in_progress',
      gymName: 'Iron Works',
      ownerEmail,
      verifiedAt: null,
      archivedAt: null,
    });

    await request(server())
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail,
        gymName: 'Second',
        address: '2 Main',
        contact: '555',
        timing: '9-5',
      })
      .expect(409)
      .expect({ statusCode: 409, message: 'Gym already exists' });

    const listed = await request(server())
      .get('/organizations')
      .query({ q: 'iron' })
      .set(as(admin))
      .expect(200);
    expect(listed.body.organizations).toEqual([
      expect.objectContaining({ id, gymName: 'Iron Works', ownerEmail }),
    ]);
    await request(server())
      .get('/organizations')
      .query({ status: 'nope' })
      .set(as(admin))
      .expect(400)
      .expect({ statusCode: 400, message: 'Query is not valid' });

    await request(server())
      .post(`/organizations/${id}/verify`)
      .set(as(admin))
      .expect(409)
      .expect({
        statusCode: 409,
        message: 'Organization information is incomplete',
      });
    await request(server())
      .post('/gyms/me/logo')
      .set(as(owner))
      .attach('logo', TINY_PNG, {
        filename: 'logo.png',
        contentType: 'image/png',
      })
      .expect(200);
    const verified = await request(server())
      .post(`/organizations/${id}/verify`)
      .set(as(admin))
      .expect(200);
    expect(verified.body.verifiedAt).toEqual(expect.any(String));
    expect(verified.body.status).toBe('setup_in_progress');

    await request(server())
      .post('/gyms/me/complete-setup')
      .set(as(owner))
      .expect(201);
    const active = await request(server())
      .post(`/organizations/${id}/activate`)
      .set(as(admin))
      .expect(200);
    expect(active.body.status).toBe('active');
    expect(active.body.activatedAt).toEqual(expect.any(String));

    const edited = await request(server())
      .patch(`/organizations/${id}`)
      .set(as(admin))
      .send({ gymName: 'Iron Works West' })
      .expect(200);
    expect(edited.body).toMatchObject({
      gymName: 'Iron Works West',
      status: 'active',
    });
    await request(server())
      .patch('/gyms/me/profile')
      .set(as(owner))
      .send({ gymName: 'Owner Edit' })
      .expect(409);

    await request(server())
      .post(`/organizations/${id}/archive`)
      .set(as(admin))
      .expect(409)
      .expect({
        statusCode: 409,
        message: 'Organization status does not allow this change',
      });
    // Switches on, so the service's active-gym check is what answers.
    await enableAllGymFeatures(platform, id);
    await request(server())
      .post(`/organizations/${id}/suspend`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .post('/members')
      .set(as(owner))
      .send({ fullName: 'Ann Zee', contact: '111222', gender: 'female' })
      .expect(409)
      .expect({
        statusCode: 409,
        message: 'Member management requires an active gym',
      });
    const operations = await request(server())
      .get('/dashboard/operations')
      .set(as(admin))
      .expect(200);
    expect(operations.body.suspendedGyms).toBe(1);
    expect(operations.body.inactiveGyms).toBe(0);

    await request(server())
      .post(`/organizations/${id}/restore`)
      .set(as(admin))
      .expect(200);
    await request(server())
      .post(`/organizations/${id}/deactivate`)
      .set(as(admin))
      .expect(200);
    const archived = await request(server())
      .post(`/organizations/${id}/archive`)
      .set(as(admin))
      .expect(200);
    expect(archived.body.status).toBe('archived');
    expect(archived.body.archivedAt).toEqual(expect.any(String));
    const hidden = await request(server())
      .get('/organizations')
      .set(as(admin))
      .expect(200);
    expect(hidden.body.organizations).toEqual([]);
    const onlyArchived = await request(server())
      .get('/organizations')
      .query({ status: 'archived' })
      .set(as(admin))
      .expect(200);
    expect(
      onlyArchived.body.organizations.map((row: { id: string }) => row.id),
    ).toEqual([id]);

    await request(server())
      .patch(`/organizations/${id}`)
      .set(as(admin))
      .send({ gymName: 'Closed' })
      .expect(409)
      .expect({ statusCode: 409, message: 'Organization is archived' });
    await request(server())
      .post(`/organizations/${id}/restore`)
      .set(as(admin))
      .expect(200)
      .expect((response) => {
        expect(response.body.status).toBe('active');
        expect(response.body.archivedAt).toBeNull();
      });

    const reassigned = await request(server())
      .put(`/organizations/${id}/owner`)
      .set(as(admin))
      .send({ ownerEmail: nextEmail })
      .expect(200);
    expect(reassigned.body.ownerEmail).toBe(nextEmail);
    await request(server()).get('/gyms/me').set(as(owner)).expect(404);

    const branches = await request(server())
      .get(`/organizations/${id}/branches`)
      .set(as(admin))
      .expect(200);
    expect(branches.body).toEqual({ branches: [], maxBranches: 0 });
    const history = await request(server())
      .get(`/organizations/${id}/history`)
      .set(as(admin))
      .expect(200);
    const actions = history.body.entries.map(
      (entry: { action: string }) => entry.action,
    );
    expect(actions).toContain('organization_created');
    expect(actions).toContain('organization_suspended');
    expect(actions).toContain('organization_owner_assigned');
    expect(JSON.stringify(history.body)).not.toMatch(/password/i);

    await request(server())
      .get('/organizations')
      .set(as(owner))
      .expect(403)
      .expect({ statusCode: 403, message: 'Permission is disabled' });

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
  });
});
