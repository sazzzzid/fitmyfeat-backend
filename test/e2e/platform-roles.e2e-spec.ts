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

describe('platform role administration', () => {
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

  it('seeds the platform hierarchy and blocks privileged access', async () => {
    const listed = await request(server()).get('/platform-roles').set(as(admin)).expect(200);
    const names = listed.body.roles.map((role: { name: string }) => role.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Super_Admin',
        'Platform_Admin',
        'Technical_Admin',
        'Onboarding_Admin',
        'Support_Admin',
        'Read_Only_Admin',
      ]),
    );
    expect(listed.body.roles.find((role: { name: string }) => role.name === 'Super_Admin')).toMatchObject({
      rank: 100,
      privileged: true,
      platformAccess: true,
      builtIn: true,
    });
    expect(listed.body.roles.find((role: { name: string }) => role.name === 'Support_Admin')).toMatchObject({
      rank: 40,
      parentRole: 'Platform_Admin',
      supportAccess: true,
      privileged: false,
    });

    await request(server())
      .patch('/platform-roles/Super_Admin')
      .set(as(admin))
      .send({ rank: 90 })
      .expect(409);
    await request(server())
      .post('/platform-roles/Support_Admin/groups/privileged_access')
      .set(as(admin))
      .expect(409);
    const supported = await request(server())
      .post('/platform-roles/Support_Admin/groups/customer_support')
      .set(as(admin))
      .expect(200);
    expect(supported.body.permissions.manage_users).toBe('enabled');
    expect(supported.body.permissions.manage_roles).toBe('disabled');

    const groups = await request(server()).get('/permission-groups').set(as(admin)).expect(200);
    expect(groups.body.groups.map((group: { code: string }) => group.code)).toContain(
      'customer_support',
    );
  }, 60_000);

  it('creates a role, records the audit, and deletes it', async () => {
    const created = await request(server())
      .post('/platform-roles')
      .set(as(admin))
      .send({
        name: 'Night_Audit',
        description: 'Overnight review',
        rank: 15,
        parentRole: 'Read_Only_Admin',
        platformAccess: true,
        supportAccess: false,
        privileged: false,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Night_Audit',
      rank: 15,
      parentRole: 'Read_Only_Admin',
      builtIn: false,
    });

    const audit = await request(server()).get('/platform-roles/audit').set(as(admin)).expect(200);
    expect(audit.body.entries.some((entry: { action: string }) => entry.action === 'role_created')).toBe(
      true,
    );
    expect(audit.body.entries[0].actorEmail).toBeTruthy();

    await request(server()).delete('/platform-roles/Night_Audit').set(as(admin)).expect(200);
    await request(server()).delete('/platform-roles/Super_Admin').set(as(admin)).expect(409);

    const { token } = await activeGymOwner(platform, 'roles@gym.test');
    await request(server()).get('/platform-roles').set(as(token)).expect(403);
  }, 60_000);
});
