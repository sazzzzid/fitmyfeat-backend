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

describe('attendance', () => {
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

  it('checks a member in once, records the QR visit, and counts today', async () => {
    const owner = await activeGymOwner(platform, 'attendance-owner@gym.test');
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
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    const product = await request(server())
      .post('/membership-products')
      .set(as(owner.token))
      .send({ name: 'Monthly', pricePaise: 100, planInterval: 'monthly' })
      .expect(201);
    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    await request(server())
      .post('/attendance/check-in')
      .set(as(owner.token))
      .send({ memberId: member.body.id })
      .expect(409);

    await request(server())
      .post(`/members/${member.body.id}/membership`)
      .set(as(owner.token))
      .send({
        productId: product.body.id,
        amountReceivedPaise: 100,
        paidOn: '2026-11-29',
        method: 'cash',
      })
      .expect(201);
    const entered = await request(server())
      .post('/attendance/check-in')
      .set(as(owner.token))
      .send({ memberId: member.body.id })
      .expect(201);
    expect(entered.body.source).toBe('manual');
    await request(server())
      .post('/attendance/check-in')
      .set(as(owner.token))
      .send({ memberId: member.body.id })
      .expect(409);
    await request(server())
      .post('/attendance/check-out')
      .set(as(owner.token))
      .send({ memberId: member.body.id })
      .expect(200);

    const code = await request(server())
      .get(`/members/${member.body.id}/attendance-code`)
      .set(as(owner.token))
      .expect(200);
    const scanned = await request(server())
      .post('/attendance/qr')
      .set(as(owner.token))
      .send({ code: code.body.code })
      .expect(201);
    expect(scanned.body.source).toBe('qr');

    const day = new Date().toISOString().slice(0, 10);
    const daily = await request(server())
      .get('/attendance/reports/daily')
      .query({ day })
      .set(as(owner.token))
      .expect(200);
    expect(daily.body.present).toBe(1);

    const overview = await request(server()).get('/gym/overview').set(as(owner.token)).expect(200);
    expect(overview.body.attendance.recorded).toBe(true);
    expect(overview.body.attendance.today).toBe(1);

    const corrected = await request(server())
      .patch(`/attendance/${entered.body.id}`)
      .set(as(owner.token))
      .send({ note: 'Reception corrected the entry' })
      .expect(200);
    expect(corrected.body.correctedAt).toEqual(expect.any(String));

    const alerts = await request(server()).get('/attendance/alerts').set(as(owner.token)).expect(200);
    expect(alerts.body.absent).toEqual([]);
  }, 60_000);
});
