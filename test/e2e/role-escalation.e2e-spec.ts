import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  captureSecurityEvents,
  type SecurityEvent,
} from '../../src/infrastructure/telemetry/security-events.js';
import {
  LAST_SUPER_ADMIN,
  ROLE_RANK_REQUIRED,
} from '../../src/platform/access-control/public.js';
import { SELF_ROLE_CHANGE } from '../../src/identity/accounts/users-rules.js';
import {
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';

const PASSWORD = 'Escalation-Test-Pass-1';
const ADMIN_EMAIL = () => process.env.SUPER_ADMIN_EMAIL ?? '';

describe('BE-P0-01 role escalation', () => {
  let platform: GymPlatform;
  let admin: string;
  let events: SecurityEvent[];
  let restoreEvents: () => void;
  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const forbidden = { statusCode: 403, message: ROLE_RANK_REQUIRED };

  async function account(email: string, roleName?: string) {
    const created = await request(server())
      .post('/users/owners')
      .set(as(admin))
      .send({ email, password: PASSWORD })
      .expect(201);
    if (roleName) {
      await request(server())
        .put('/users/role')
        .set(as(admin))
        .send({ email, roleName })
        .expect(200);
    }
    return {
      id: created.body.id as string,
      email,
      token: await signIn(platform.app, email, PASSWORD),
    };
  }

  async function roleOf(email: string) {
    const user = await platform.prisma.userAccount.findFirstOrThrow({
      where: { email },
      select: { role: { select: { name: true } } },
    });
    return user.role.name;
  }

  async function superAdmin() {
    const user = await platform.prisma.userAccount.findFirstOrThrow({
      where: { email: ADMIN_EMAIL() },
    });
    const session = await platform.prisma.userSession.findFirstOrThrow({
      where: { userId: user.id, revokedAt: null },
    });
    return { id: user.id, sessionId: session.id };
  }

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
    admin = await adminToken(platform.app);
    events = [];
    restoreEvents = captureSecurityEvents((entry) => events.push(entry));
  });

  afterAll(async () => {
    restoreEvents?.();
    await platform.app.close();
  });

  it('AC1, AC2: Support_Admin cannot give itself or anyone a role at or above its rank', async () => {
    const support = await account('support@gym.test', 'Support_Admin');
    const owner = await account('owner@gym.test');
    await request(server())
      .put('/users/role')
      .set(as(support.token))
      .send({ email: support.email, roleName: 'Super_Admin' })
      .expect(403)
      .expect({ statusCode: 403, message: SELF_ROLE_CHANGE });
    await request(server())
      .put('/users/role')
      .set(as(support.token))
      .send({ email: owner.email, roleName: 'Super_Admin' })
      .expect(403)
      .expect(forbidden);
    await request(server())
      .put('/users/role')
      .set(as(support.token))
      .send({ email: owner.email, roleName: 'Platform_Admin' })
      .expect(403)
      .expect(forbidden);
    await request(server())
      .put('/users/role')
      .set(as(support.token))
      .send({ email: owner.email, roleName: 'Support_Admin' })
      .expect(403)
      .expect(forbidden);
    expect(await roleOf(support.email)).toBe('Support_Admin');
    expect(await roleOf(owner.email)).toBe('Gym_Owner');
    expect(events.map((entry) => entry.event)).toContain('role_rank_refused');
    expect(events.map((entry) => entry.event)).toContain(
      'role_self_change_refused',
    );
    const audits = await platform.prisma.auditLog.count({
      where: { actorUserId: support.id },
    });
    expect(audits).toBe(0);
  });

  it('AC3, AC4, AC6: Platform_Admin assigns lower roles only', async () => {
    const platformAdmin = await account('platform@gym.test', 'Platform_Admin');
    const peer = await account('platform2@gym.test', 'Platform_Admin');
    const owner = await account('owner@gym.test');
    await request(server())
      .put('/users/role')
      .set(as(platformAdmin.token))
      .send({ email: owner.email, roleName: 'Support_Admin' })
      .expect(200)
      .expect({ email: owner.email, role: 'Support_Admin' });
    await request(server())
      .put('/users/role')
      .set(as(platformAdmin.token))
      .send({ email: owner.email, roleName: 'Super_Admin' })
      .expect(403)
      .expect(forbidden);
    await request(server())
      .put('/users/role')
      .set(as(platformAdmin.token))
      .send({ email: peer.email, roleName: 'Read_Only_Admin' })
      .expect(403)
      .expect(forbidden);
    expect(await roleOf(owner.email)).toBe('Support_Admin');
    expect(await roleOf(peer.email)).toBe('Platform_Admin');
  });

  it('AC5: Onboarding_Admin cannot lock or deactivate the Super_Admin', async () => {
    const onboarding = await account('onboarding@gym.test', 'Onboarding_Admin');
    const target = await superAdmin();
    for (const change of ['lock', 'deactivate']) {
      await request(server())
        .post(`/users/${target.id}/${change}`)
        .set(as(onboarding.token))
        .expect(403)
        .expect(forbidden);
    }
    await signIn(
      platform.app,
      ADMIN_EMAIL(),
      process.env.SUPER_ADMIN_PASSWORD ?? '',
    );
    await request(server()).get('/auth/me').set(as(admin)).expect(200);
  });

  it('item 4: every manage_users route that acts on a higher-ranked account is refused without side effects', async () => {
    const support = await account('support@gym.test', 'Support_Admin');
    const target = await superAdmin();
    const routes: Array<{
      method: 'get' | 'post' | 'patch';
      path: string;
      body?: object;
    }> = [
      { method: 'post', path: `/users/${target.id}/activate` },
      { method: 'post', path: `/users/${target.id}/deactivate` },
      { method: 'post', path: `/users/${target.id}/lock` },
      { method: 'post', path: `/users/${target.id}/unlock` },
      { method: 'post', path: `/users/${target.id}/reset-access` },
      { method: 'post', path: `/users/${target.id}/verify` },
      { method: 'post', path: `/users/${target.id}/unverify` },
      {
        method: 'patch',
        path: `/users/${target.id}`,
        body: { displayName: 'X', contact: '1' },
      },
      { method: 'get', path: `/users/${target.id}/sessions` },
      { method: 'post', path: `/users/${target.id}/sessions/revoke-all` },
      {
        method: 'post',
        path: `/users/${target.id}/sessions/${target.sessionId}/revoke`,
      },
      { method: 'post', path: `/audit/sessions/${target.sessionId}/revoke` },
      {
        method: 'post',
        path: `/users/${target.id}/organization`,
        body: { organizationId: randomUUID() },
      },
    ];
    for (const route of routes) {
      const pending = request(server())
        [route.method](route.path)
        .set(as(support.token));
      const response = await (route.body ? pending.send(route.body) : pending);
      expect({
        route: `${route.method} ${route.path}`,
        status: response.status,
        body: response.body,
      }).toEqual({
        route: `${route.method} ${route.path}`,
        status: 403,
        body: forbidden,
      });
    }
    const stored = await platform.prisma.userAccount.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(stored.lockedAt).toBeNull();
    expect(stored.disabledAt).toBeNull();
    const session = await platform.prisma.userSession.findUniqueOrThrow({
      where: { id: target.sessionId },
    });
    expect(session.revokedAt).toBeNull();
    await request(server()).get('/auth/me').set(as(admin)).expect(200);
    expect(
      await platform.prisma.auditLog.count({
        where: { actorUserId: support.id },
      }),
    ).toBe(0);
    expect(
      events.filter((entry) => entry.event === 'role_rank_refused'),
    ).toHaveLength(routes.length);
  });

  it('item 4: Support_Admin still manages a lower-ranked Gym_Owner', async () => {
    const support = await account('support@gym.test', 'Support_Admin');
    const owner = await account('owner@gym.test');
    await request(server())
      .post(`/users/${owner.id}/lock`)
      .set(as(support.token))
      .expect(200);
    await request(server())
      .post(`/users/${owner.id}/unlock`)
      .set(as(support.token))
      .expect(200);
    const sessions = await request(server())
      .get(`/users/${owner.id}/sessions`)
      .set(as(support.token))
      .expect(200);
    expect(sessions.body.sessions).toEqual([]);
    const fresh = await signIn(platform.app, owner.email, PASSWORD);
    const sid = (
      await platform.prisma.userSession.findFirstOrThrow({
        where: { userId: owner.id, revokedAt: null },
      })
    ).id;
    await request(server())
      .post(`/audit/sessions/${sid}/revoke`)
      .set(as(support.token))
      .expect(200);
    await request(server()).get('/auth/me').set(as(fresh)).expect(401);
  });

  it('AC7: Super_Admin assigns any role except its own and never removes the last active Super_Admin', async () => {
    const self = await superAdmin();
    const other = await account('second@gym.test');
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: ADMIN_EMAIL(), roleName: 'Gym_Owner' })
      .expect(403)
      .expect({ statusCode: 403, message: SELF_ROLE_CHANGE });
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: other.email, roleName: 'Platform_Admin' })
      .expect(200);
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: other.email, roleName: 'Super_Admin' })
      .expect(200);
    const second = await signIn(platform.app, other.email, PASSWORD);

    // Two Super_Admins lock each other at the same time. The Super_Admin role
    // row lock serializes them, so one change wins and the other is refused
    // (409, or 401 if it arrives after its own account was already locked).
    const results = await Promise.all([
      request(server()).post(`/users/${other.id}/lock`).set(as(admin)),
      request(server()).post(`/users/${self.id}/lock`).set(as(second)),
    ]);
    const statuses = results
      .map((result) => result.status)
      .sort((a, b) => a - b);
    expect([
      [200, 401],
      [200, 409],
    ]).toContainEqual(statuses);
    for (const result of results.filter((item) => item.status === 409)) {
      expect(result.body).toEqual({
        statusCode: 409,
        message: LAST_SUPER_ADMIN,
      });
    }
    const remaining = await platform.prisma.userAccount.count({
      where: {
        role: { name: 'Super_Admin' },
        disabledAt: null,
        lockedAt: null,
      },
    });
    expect(remaining).toBe(1);
  });

  it('AC7: two Super_Admins demoting each other keep one active Super_Admin', async () => {
    const other = await account('second@gym.test', 'Super_Admin');
    const results = await Promise.all([
      request(server())
        .put('/users/role')
        .set(as(admin))
        .send({ email: other.email, roleName: 'Gym_Owner' }),
      request(server())
        .put('/users/role')
        .set(as(other.token))
        .send({ email: ADMIN_EMAIL(), roleName: 'Gym_Owner' }),
    ]);
    // The loser is refused by rank (403) if the winner's commit is visible to
    // its authority check, or by the last-Super_Admin rule (409) otherwise.
    const statuses = results
      .map((result) => result.status)
      .sort((a, b) => a - b);
    expect([
      [200, 403],
      [200, 409],
    ]).toContainEqual(statuses);
    const remaining = await platform.prisma.userAccount.count({
      where: {
        role: { name: 'Super_Admin' },
        disabledAt: null,
        lockedAt: null,
      },
    });
    expect(remaining).toBe(1);
  });

  it('AC8: a privileged role needs a privileged actor even at a lower rank', async () => {
    await request(server())
      .post('/platform-roles')
      .set(as(admin))
      .send({
        name: 'Finance_Auditor',
        rank: 30,
        parentRole: 'Platform_Admin',
        platformAccess: true,
        supportAccess: false,
        privileged: true,
      })
      .expect(201);
    const support = await account('support@gym.test', 'Support_Admin');
    const platformAdmin = await account('platform@gym.test', 'Platform_Admin');
    const owner = await account('owner@gym.test');
    await request(server())
      .put('/users/role')
      .set(as(support.token))
      .send({ email: owner.email, roleName: 'Finance_Auditor' })
      .expect(403)
      .expect(forbidden);
    await request(server())
      .put('/users/role')
      .set(as(platformAdmin.token))
      .send({ email: owner.email, roleName: 'Finance_Auditor' })
      .expect(200);
  });

  it('AC9: Gym_Staff is never assignable and a staff account keeps its role', async () => {
    const owner = await account('owner@gym.test');
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: owner.email, roleName: 'Gym_Staff' })
      .expect(400)
      .expect({ statusCode: 400, message: 'Role assignment is not valid' });
    const gym = await request(server())
      .post('/gyms')
      .set(as(owner.token))
      .expect(201);
    const staffRole = await platform.prisma.role.findUniqueOrThrow({
      where: { name: 'Gym_Staff' },
    });
    const template = await platform.prisma.roleTemplate.findUniqueOrThrow({
      where: { name: 'Staff' },
    });
    const staffUser = await platform.prisma.userAccount.create({
      data: {
        email: 'staff@gym.test',
        emailKey: 'staff@gym.test',
        passwordHash: 'not-a-real-hash',
        roleId: staffRole.id,
      },
    });
    await platform.prisma.staffMember.create({
      data: {
        userId: staffUser.id,
        gymId: gym.body.id as string,
        fullName: 'Desk Staff',
        title: 'reception',
        templateId: template.id,
        canView: true,
        canCreate: false,
        canManage: false,
      },
    });
    await request(server())
      .put('/users/role')
      .set(as(admin))
      .send({ email: 'staff@gym.test', roleName: 'Gym_Owner' })
      .expect(409)
      .expect({ statusCode: 409, message: 'Staff role cannot be changed' });
  });
});
