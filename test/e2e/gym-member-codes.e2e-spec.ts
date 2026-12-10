import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym and member codes', () => {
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
    await platform?.app.close();
  });

  it('assigns independent member codes and keeps both codes stable', async () => {
    const gymA = await activeGymOwner(platform, 'code-a@gym.test');
    const gymB = await activeGymOwner(platform, 'code-b@gym.test');
    const mine = await request(server()).get('/gyms/me').set(as(gymA.token)).expect(200);
    expect(mine.body.gymCode).toMatch(/^[0-9]{4}$/);
    const other = await request(server()).get('/gyms/me').set(as(gymB.token)).expect(200);
    expect(other.body.gymCode).not.toBe(mine.body.gymCode);

    const admin = await adminToken(platform.app);
    const plan = await platform.prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } });
    for (const gymId of [gymA.gymId, gymB.gymId]) {
      await platform.prisma.subscription.create({
        data: {
          gymId,
          planId: plan.id,
          status: 'active',
          planName: plan.name,
          priceMonthlyPaise: 100,
          featureFlags: [],
          maxMembers: null,
          maxStaff: null,
          maxBranches: null,
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
        },
      });
      await request(server())
        .patch(`/admin/gyms/${gymId}/permissions`)
        .set(as(admin))
        .send({ permission: 'manage_members', enabled: true })
        .expect(200);
    }
    const first = await postMember(server(), gymA.token, {
      fullName: 'Ada',
      contact: '555-0101',
    }).expect(201);
    const second = await postMember(server(), gymA.token, {
      fullName: 'Bea',
      contact: '555-0102',
    }).expect(201);
    const elsewhere = await postMember(server(), gymB.token, {
      fullName: 'Cy',
      contact: '555-0101',
    }).expect(201);
    expect(first.body.memberCode).toBe('MEM-0001');
    expect(second.body.memberCode).toBe('MEM-0002');
    expect(elsewhere.body.memberCode).toBe('MEM-0001');

    const updated = await request(server())
      .patch(`/members/${first.body.id}`)
      .set(as(gymA.token))
      .send({ contact: '555-0199' })
      .expect(200);
    expect(updated.body.memberCode).toBe('MEM-0001');
    const left = await request(server())
      .post(`/members/${first.body.id}/leave`)
      .set(as(gymA.token))
      .expect(200);
    expect(left.body.memberCode).toBe('MEM-0001');

    const profile = await request(server())
      .patch('/gyms/me/profile')
      .set(as(gymA.token))
      .send({ gymName: 'Renamed Gym' });
    if (profile.status === 200) {
      expect(profile.body.gymCode).toBe(mine.body.gymCode);
    } else {
      expect(profile.status).toBe(409);
      const reread = await request(server()).get('/gyms/me').set(as(gymA.token)).expect(200);
      expect(reread.body.gymCode).toBe(mine.body.gymCode);
    }

    await request(server()).get('/members/0001').set(as(gymA.token)).expect(404);
  });

  it('rejects a client-supplied code and stores nothing', async () => {
    const admin = await adminToken(platform.app);
    await request(server())
      .post('/auth/register')
      .send({ email: 'code-owner@gym.test', password: 'owner-password' })
      .expect(201);
    const rejected = await request(server())
      .post('/organizations')
      .set(as(admin))
      .send({
        ownerEmail: 'code-owner@gym.test',
        gymName: 'Coded',
        address: '1 Road',
        contact: '555-0100',
        timing: '9-5',
        gymCode: '0042',
      })
      .expect(400);
    expect(rejected.body.message).toBeTruthy();
    expect(await platform.prisma.gym.count()).toBe(0);

    const owner = await activeGymOwner(platform, 'code-member@gym.test');
    const plan = await platform.prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } });
    await platform.prisma.subscription.create({
      data: {
        gymId: owner.gymId,
        planId: plan.id,
        status: 'active',
        planName: plan.name,
        priceMonthlyPaise: 100,
        featureFlags: [],
        maxMembers: null,
        maxStaff: null,
        maxBranches: null,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    await request(server())
      .patch(`/admin/gyms/${owner.gymId}/permissions`)
      .set(as(admin))
      .send({ permission: 'manage_members', enabled: true })
      .expect(200);
    await postMember(server(), { Authorization: `Bearer ${owner.token}` }, {
      fullName: 'Dee',
      contact: '555-0108',
    })
      .field('memberCode', '0009')
      .expect(400);
    expect(await platform.prisma.member.count({ where: { gymId: owner.gymId } })).toBe(0);
    const token = await signIn(platform.app, 'code-member@gym.test', 'owner-password');
    expect(token).toEqual(expect.any(String));
  });
});
