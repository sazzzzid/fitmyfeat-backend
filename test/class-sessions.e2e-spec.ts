import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  type GymPlatform,
} from './helpers/gym-platform.js';

describe('classes and sessions', () => {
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

  it('fills a class, keeps the next member waiting, and counts attendance', async () => {
    const owner = await activeGymOwner(platform, 'class-owner@gym.test');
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
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({ email: 'coach@gym.test', password: 'staff-password', fullName: 'Ria Sen', title: 'trainer', template: 'Staff' })
      .expect(201);
    const trainer = await platform.prisma.staffMember.findFirstOrThrow({ where: { gymId: owner.gymId } });
    const created = await request(server())
      .post('/classes')
      .set(as(owner.token))
      .send({ name: 'Yoga', capacity: 1, trainerId: trainer.id })
      .expect(201);
    await request(server())
      .put(`/classes/${created.body.id}/schedule`)
      .set(as(owner.token))
      .send({ slots: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, starts: '06:00', ends: '07:00' })) })
      .expect(200);
    const day = await request(server()).get('/class-sessions').query({ day: '2026-11-30' }).set(as(owner.token)).expect(200);
    expect(day.body.sessions[0].className).toBe('Yoga');
    const first = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    const second = await postMember(server(), owner.token, { fullName: 'Dev Sen', contact: '555-0101' }).expect(201);
    const booked = await request(server())
      .post(`/class-sessions/${day.body.sessions[0].id}/bookings`)
      .set(as(owner.token))
      .send({ memberId: first.body.id })
      .expect(201);
    expect(booked.body.status).toBe('requested');
    await request(server()).post(`/class-bookings/${booked.body.id}/approve`).set(as(owner.token)).expect(200);
    const waiting = await request(server())
      .post(`/class-sessions/${day.body.sessions[0].id}/bookings`)
      .set(as(owner.token))
      .send({ memberId: second.body.id })
      .expect(201);
    expect(waiting.body.status).toBe('waiting');
    await request(server()).post(`/class-bookings/${waiting.body.id}/approve`).set(as(owner.token)).expect(409);
    await request(server()).patch(`/class-bookings/${booked.body.id}`).set(as(owner.token)).send({ status: 'attended' }).expect(200);
    const report = await request(server())
      .get('/classes/reports')
      .query({ from: '2026-11-30', to: '2026-11-30' })
      .set(as(owner.token))
      .expect(200);
    expect(report.body).toMatchObject({ sessionCount: 1, bookingCount: 2, attendedCount: 1 });
    const overview = await request(server()).get('/gym/overview').set(as(owner.token)).expect(200);
    expect(overview.body.classes.recorded).toBe(true);
    expect(overview.body.classes.upcoming.some((label: string) => label.startsWith('Yoga · '))).toBe(true);
  }, 60_000);
});
