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

describe('member app management', () => {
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

  it('stores branding, module flags, an announcement, and an unsent message', async () => {
    const owner = await activeGymOwner(platform, 'app-owner@gym.test');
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
    const settings = await request(server()).get('/member-app').set(as(owner.token)).expect(200);
    expect(settings.body.appName).toBe('Iron Works');
    expect(settings.body.modules.workouts).toBe(true);
    expect(settings.body.membership.showPrice).toBe(false);
    await request(server()).put('/member-app/branding').set(as(owner.token)).send({ primaryColor: '#112233' }).expect(200);
    await request(server()).put('/member-app/modules').set(as(owner.token)).send({ workouts: false }).expect(200);
    await request(server()).put('/member-app/attendance').set(as(owner.token)).send({ qrEnabled: false }).expect(200);
    await request(server()).put('/member-app/content').set(as(owner.token)).send({ welcomeTitle: 'Hello' }).expect(200);
    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    const disabled = await request(server()).post(`/member-app/accounts/${member.body.id}/disable`).set(as(owner.token)).expect(200);
    expect(disabled.body.appEnabled).toBe(false);
    const note = await request(server())
      .post('/member-app/announcements')
      .set(as(owner.token))
      .send({ title: 'Holiday hours', body: 'We open at 8.' })
      .expect(201);
    await request(server()).patch(`/member-app/announcements/${note.body.id}`).set(as(owner.token)).send({ published: true }).expect(200);
    const push = await request(server())
      .post('/member-app/notifications')
      .set(as(owner.token))
      .send({ title: 'Class reminder', body: 'Yoga is at 6.' })
      .expect(201);
    expect(push.body).toMatchObject({ delivery: 'recorded', sent: false });
    const message = await request(server())
      .post('/member-app/messages')
      .set(as(owner.token))
      .send({ memberId: member.body.id, body: 'Your plan is ready.' })
      .expect(201);
    expect(message.body.sent).toBe(false);
  }, 60_000);
});
