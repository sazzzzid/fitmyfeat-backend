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

describe('member support', () => {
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

  it('resolves a complaint, reviews feedback, and records a trainer note', async () => {
    const owner = await activeGymOwner(platform, 'support-owner@gym.test');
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
    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    const ticket = await request(server())
      .post('/member-support/tickets')
      .set(as(owner.token))
      .send({ memberId: member.body.id, kind: 'complaint', subject: 'Noise', body: 'The music is loud.' })
      .expect(201);
    await request(server()).post(`/member-support/tickets/${ticket.body.id}/notes`).set(as(owner.token)).send({ body: 'Asked the floor team.' }).expect(201);
    const resolved = await request(server())
      .post(`/member-support/tickets/${ticket.body.id}/resolve`)
      .set(as(owner.token))
      .send({ resolution: 'Volume lowered.' })
      .expect(200);
    expect(resolved.body.status).toBe('resolved');
    await request(server()).post(`/member-support/tickets/${ticket.body.id}/notes`).set(as(owner.token)).send({ body: 'Again' }).expect(409);

    const feedback = await request(server())
      .post('/member-support/feedback')
      .set(as(owner.token))
      .send({ memberId: member.body.id, rating: 4, body: 'Clean changing room.' })
      .expect(201);
    await request(server()).post(`/member-support/feedback/${feedback.body.id}/review`).set(as(owner.token)).send({}).expect(200);

    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({ email: 'coach@gym.test', password: 'staff-password', fullName: 'Ria Sen', title: 'trainer', template: 'Staff' })
      .expect(201);
    const trainer = await platform.prisma.staffMember.findFirstOrThrow({ where: { gymId: owner.gymId } });
    const message = await request(server())
      .post('/member-support/trainer-messages')
      .set(as(owner.token))
      .send({ staffId: trainer.id, body: 'Cover the evening class.' })
      .expect(201);
    expect(message.body).toMatchObject({ delivery: 'recorded', sent: false });

    const notice = await request(server())
      .post('/member-support/announcements')
      .set(as(owner.token))
      .send({ title: 'Holiday hours', body: 'We close at 6.' })
      .expect(201);
    const published = await request(server())
      .patch(`/member-support/announcements/${notice.body.id}`)
      .set(as(owner.token))
      .send({ published: true })
      .expect(200);
    expect(published.body.published).toBe(true);
  }, 60_000);
});
