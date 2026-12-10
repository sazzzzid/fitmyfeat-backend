import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('leads and CRM', () => {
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

  it('captures a website enquiry, assigns staff, and reports a conversion', async () => {
    const owner = await activeGymOwner(platform, 'lead-owner@gym.test');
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
    await platform.prisma.gymWebsite.create({
      data: { gymId: owner.gymId, subdomain: 'asha-gym', subdomainActive: true, verificationToken: 'ffv_test' },
    });
    await request(server()).post('/website-enquiries').send({ subdomain: 'missing', fullName: 'No Gym', contact: '1' }).expect(404);
    const enquiry = await request(server())
      .post('/website-enquiries')
      .send({ subdomain: 'asha-gym', fullName: 'Asha Rao', contact: '555-0100', note: 'Asked about mornings' })
      .expect(201);
    expect(enquiry.body.source).toBe('website');

    const walkIn = await request(server())
      .post('/leads')
      .set(as(owner.token))
      .send({ fullName: 'Dev Sen', contact: '555-0101', source: 'walk_in' })
      .expect(201);
    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({ email: 'desk@gym.test', password: 'staff-password', fullName: 'Mina Das', title: 'reception', template: 'Staff' })
      .expect(201);
    const staff = await platform.prisma.staffMember.findFirstOrThrow({ where: { gymId: owner.gymId } });
    const assigned = await request(server())
      .put(`/leads/${walkIn.body.id}/assignee`)
      .set(as(owner.token))
      .send({ staffId: staff.id })
      .expect(200);
    expect(assigned.body.assignee.fullName).toBe('Mina Das');
    const followUp = await request(server())
      .post(`/leads/${walkIn.body.id}/follow-ups`)
      .set(as(owner.token))
      .send({ dueOn: '2026-12-02', note: 'Call after lunch' })
      .expect(201);
    await request(server()).post(`/lead-follow-ups/${followUp.body.id}/complete`).set(as(owner.token)).expect(200);
    const trial = await request(server())
      .post(`/leads/${walkIn.body.id}/trials`)
      .set(as(owner.token))
      .send({ trialOn: '2026-12-03' })
      .expect(201);
    await request(server()).patch(`/lead-trials/${trial.body.id}`).set(as(owner.token)).send({ status: 'attended' }).expect(200);
    await request(server())
      .patch(`/leads/${walkIn.body.id}`)
      .set(as(owner.token))
      .send({ stage: 'lost' })
      .expect(400);
    await request(server())
      .patch(`/leads/${walkIn.body.id}`)
      .set(as(owner.token))
      .send({ stage: 'lost', lostReason: 'Price' })
      .expect(200);
    await request(server())
      .patch(`/leads/${enquiry.body.id}`)
      .set(as(owner.token))
      .send({ stage: 'converted' })
      .expect(200);
    await request(server())
      .post(`/leads/${enquiry.body.id}/notes`)
      .set(as(owner.token))
      .send({ body: 'Too late' })
      .expect(409);

    const report = await request(server()).get('/leads/reports/conversion').set(as(owner.token)).expect(200);
    expect(report.body).toMatchObject({ total: 2, converted: 1, conversionPercent: 50 });
    const overview = await request(server()).get('/gym/overview').set(as(owner.token)).expect(200);
    expect(overview.body.leads).toEqual({ recorded: true, enquiries: 0, conversions: 1 });
    const history = await request(server()).get(`/leads/${enquiry.body.id}/history`).set(as(owner.token)).expect(200);
    expect(history.body.events.map((event: { kind: string }) => event.kind)).toContain('stage');
  }, 60_000);
});
