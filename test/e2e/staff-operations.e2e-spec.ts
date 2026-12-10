import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('staff operations', () => {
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

  it('lists roles, stores a shift and leave, and assigns a trainer', async () => {
    const owner = await activeGymOwner(platform, 'staff-owner@gym.test');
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
    const trainer = await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'trainer@gym.test',
        password: 'staff-password',
        fullName: 'Ria Sen',
        title: 'trainer',
        template: 'Staff',
      })
      .expect(201);
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'desk@gym.test',
        password: 'staff-password',
        fullName: 'Desk One',
        title: 'reception',
        template: 'Staff',
      })
      .expect(201);
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'manager@gym.test',
        password: 'staff-password',
        fullName: 'Maya Rao',
        title: 'accountant',
        template: 'Manager',
      })
      .expect(201);

    expect((await request(server()).get('/staff/trainers').set(as(owner.token)).expect(200)).body.staff).toHaveLength(1);
    expect((await request(server()).get('/staff/reception').set(as(owner.token)).expect(200)).body.staff[0].title).toBe('reception');
    expect((await request(server()).get('/staff/managers').set(as(owner.token)).expect(200)).body.staff[0].template).toBe('Manager');

    const profile = await request(server())
      .patch(`/staff/${trainer.body.id}/profile`)
      .set(as(owner.token))
      .send({ phone: '555-0100', bio: 'Strength coach' })
      .expect(200);
    expect(profile.body).toMatchObject({ phone: '555-0100', bio: 'Strength coach' });

    await request(server())
      .put(`/staff/${trainer.body.id}/shifts`)
      .set(as(owner.token))
      .send({ shifts: [{ weekday: 1, starts: '06:00', ends: '14:00' }] })
      .expect(200);
    await request(server())
      .post(`/staff/${trainer.body.id}/attendance`)
      .set(as(owner.token))
      .send({ day: '2026-11-29', status: 'present' })
      .expect(200);
    const leave = await request(server())
      .post(`/staff/${trainer.body.id}/leave`)
      .set(as(owner.token))
      .send({ startsOn: '2026-12-01', endsOn: '2026-12-02', reason: 'Personal' })
      .expect(201);
    await request(server())
      .post(`/staff-leave/${leave.body.id}/approve`)
      .set(as(owner.token))
      .expect(200);

    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0199' }).expect(201);
    const assigned = await request(server())
      .put(`/members/${member.body.id}/trainer`)
      .set(as(owner.token))
      .send({ staffId: trainer.body.id })
      .expect(200);
    expect(assigned.body.fullName).toBe('Ria Sen');
    const desk = (await request(server()).get('/staff/reception').set(as(owner.token))).body.staff[0];
    await request(server())
      .put(`/members/${member.body.id}/trainer`)
      .set(as(owner.token))
      .send({ staffId: desk.id })
      .expect(409);
  }, 60_000);
});
