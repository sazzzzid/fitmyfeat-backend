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

describe('marketing and retention', () => {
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

  it('records an offer, a referral reward, and an unsent campaign', async () => {
    const owner = await activeGymOwner(platform, 'market-owner@gym.test');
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
    await request(server()).put('/marketing/channels').set(as(owner.token)).send({ email: true }).expect(200);
    const offer = await request(server())
      .post('/marketing/offers')
      .set(as(owner.token))
      .send({ name: 'New year', percentOff: 20 })
      .expect(201);
    expect(offer.body.percentOff).toBe(20);
    const coupon = await request(server())
      .post('/marketing/coupons')
      .set(as(owner.token))
      .send({ code: 'save10', percentOff: 10, maxUses: 2 })
      .expect(201);
    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    await request(server()).post(`/marketing/coupons/${coupon.body.id}/redeem`).set(as(owner.token)).send({ memberId: member.body.id }).expect(200);
    await request(server()).put('/marketing/referral').set(as(owner.token)).send({ enabled: true, rewardPoints: 50 }).expect(200);
    const referral = await request(server())
      .post('/marketing/referrals')
      .set(as(owner.token))
      .send({ referrerId: member.body.id, referredName: 'Dev Sen', referredContact: '555-0101' })
      .expect(201);
    await request(server()).post(`/marketing/referrals/${referral.body.id}/convert`).set(as(owner.token)).expect(200);
    const campaign = await request(server())
      .post('/marketing/campaigns/members')
      .set(as(owner.token))
      .send({ name: 'Welcome back', channel: 'email', body: 'We miss you.', audience: 'active' })
      .expect(201);
    expect(campaign.body).toMatchObject({ recipientCount: 1, delivery: 'recorded', sent: false });
    const today = new Date();
    await request(server()).put('/marketing/birthdays').set(as(owner.token)).send({ enabled: true, channel: 'email', body: 'Happy birthday.' }).expect(200);
    await request(server())
      .put(`/marketing/birthdays/${member.body.id}`)
      .set(as(owner.token))
      .send({ month: today.getUTCMonth() + 1, day: today.getUTCDate() })
      .expect(200);
    const birthdays = await request(server()).post('/marketing/birthdays/run').set(as(owner.token)).expect(201);
    expect(birthdays.body.recipientCount).toBe(1);
    const reward = await request(server()).post('/marketing/rewards').set(as(owner.token)).send({ name: 'Shake', pointsCost: 50 }).expect(201);
    const granted = await request(server()).post(`/marketing/rewards/${reward.body.id}/grant`).set(as(owner.token)).send({ memberId: member.body.id }).expect(200);
    expect(granted.body.points).toBe(0);
  }, 60_000);
});
