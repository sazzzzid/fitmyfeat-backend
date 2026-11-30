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

describe('membership management', () => {
  let platform: GymPlatform;

  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const payment = { amountReceivedPaise: 100, paidOn: '2026-11-29', method: 'cash' };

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

  it('stores a yearly plan, extends it, records history, and approves cancellation', async () => {
    const owner = await activeGymOwner(platform, 'plans-owner@gym.test');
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
    const yearly = await request(server())
      .post('/membership-products')
      .set(as(owner.token))
      .send({
        name: 'Yearly',
        pricePaise: 120000,
        planInterval: 'yearly',
        benefits: ['Cardio'],
        rules: 'No freeze during the first 30 days.',
      })
      .expect(201);
    expect(yearly.body).toMatchObject({
      planInterval: 'yearly',
      durationDays: 365,
      benefits: ['Cardio'],
    });
    const monthly = await request(server())
      .post('/membership-products')
      .set(as(owner.token))
      .send({ name: 'Monthly', pricePaise: 20000, planInterval: 'monthly' })
      .expect(201);

    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    await request(server())
      .post(`/members/${member.body.id}/membership`)
      .set(as(owner.token))
      .send({ productId: yearly.body.id, ...payment })
      .expect(201);
    const premium = await request(server())
      .post('/membership-products')
      .set(as(owner.token))
      .send({ name: 'Premium', pricePaise: 200000, planInterval: 'yearly' })
      .expect(201);
    await request(server())
      .post(`/members/${member.body.id}/membership/downgrade`)
      .set(as(owner.token))
      .send({ productId: premium.body.id, ...payment })
      .expect(409);
    const downgraded = await request(server())
      .post(`/members/${member.body.id}/membership/downgrade`)
      .set(as(owner.token))
      .send({ productId: monthly.body.id, ...payment })
      .expect(200);
    expect(downgraded.body.membership.productName).toBe('Monthly');

    const extended = await request(server())
      .post(`/members/${member.body.id}/membership/extend`)
      .set(as(owner.token))
      .send({ days: 7 })
      .expect(200);
    expect(extended.body.days).toBe(7);

    const requested = await request(server())
      .post(`/members/${member.body.id}/membership/cancellation`)
      .set(as(owner.token))
      .send({ reason: 'Moving away' })
      .expect(201);
    await request(server())
      .post(`/membership-cancellations/${requested.body.id}/approve`)
      .set(as(owner.token))
      .expect(200);

    const expired = await request(server())
      .get('/memberships/expired')
      .set(as(owner.token))
      .expect(200);
    expect(expired.body.memberships[0]).toMatchObject({ memberId: member.body.id, productName: 'Monthly' });

    const history = await request(server())
      .get(`/members/${member.body.id}/membership/history`)
      .set(as(owner.token))
      .expect(200);
    expect(history.body.plans.map((row: { action: string }) => row.action)).toEqual(['switch', 'assign']);
    expect(history.body.extensions).toHaveLength(1);
    expect(history.body.cancellations[0].status).toBe('approved');
  }, 60_000);
});
