import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { TINY_PNG } from '../helpers/tiny-png.js';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('gym website content', () => {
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

  it('publishes a page, accepts a trial, and maps a custom domain', async () => {
    const owner = await activeGymOwner(platform, 'site-owner@gym.test');
    const plan = await platform.prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } });
    await platform.prisma.subscription.create({
      data: {
        gymId: owner.gymId,
        planId: plan.id,
        status: 'active',
        planName: plan.name,
        priceMonthlyPaise: 100,
        featureFlags: ['custom_domain'],
        maxMembers: null,
        maxStaff: null,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    const editor = await request(server()).get('/gyms/me/website').set(as(owner.token)).expect(200);
    expect(editor.body.branding.primaryColor).toBe('#111827');
    await request(server())
      .put('/gyms/me/website/content')
      .set(as(owner.token))
      .send({ headline: 'Train with us', about: 'A neighbourhood gym.', seoTitle: 'Asha Gym', facilities: ['Free weights'] })
      .expect(200);
    await request(server())
      .post('/gyms/me/website/testimonials')
      .set(as(owner.token))
      .send({ name: 'Asha Rao', quote: 'The morning class is excellent.' })
      .expect(201);
    const image = await request(server())
      .post('/gyms/me/website/gallery')
      .set(as(owner.token))
      .attach('image', TINY_PNG, { filename: 'floor.png', contentType: 'image/png' })
      .expect(201);
    await request(server()).put('/gyms/me/website/template').set(as(owner.token)).send({ templateCode: 'classic' }).expect(200);
    await platform.prisma.gymWebsite.update({
      where: { gymId: owner.gymId },
      data: { subdomain: 'asha-site', subdomainActive: true },
    });
    await request(server()).get('/website-pages/asha-site').expect(404);
    await request(server()).post('/gyms/me/website/publish').set(as(owner.token)).expect(200);
    const page = await request(server()).get('/website-pages/asha-site').expect(200);
    expect(page.body.headline).toBe('Train with us');
    expect(page.body.templateCode).toBe('classic');
    expect(page.body.testimonials).toHaveLength(1);
    await request(server()).get(`/website-pages/asha-site/gallery/${image.body.id}`).expect(200);
    const trial = await request(server())
      .post('/website-trials')
      .send({ subdomain: 'asha-site', fullName: 'Dev Sen', contact: '555-0101', trialOn: '2026-12-04' })
      .expect(201);
    expect(trial.body.status).toBe('scheduled');
    await request(server()).put('/gyms/me/website/content').set(as(owner.token)).send({ enquiriesEnabled: false }).expect(200);
    await request(server())
      .post('/website-enquiries')
      .send({ subdomain: 'asha-site', fullName: 'Asha Rao', contact: '555-0100' })
      .expect(409);
    const domain = await request(server())
      .put('/gyms/me/website/domain')
      .set(as(owner.token))
      .send({ domain: 'asha.example' })
      .expect(200);
    expect(domain.body.customDomain).toBe('asha.example');
    await request(server()).post('/gyms/me/website/unpublish').set(as(owner.token)).expect(200);
    await request(server()).get('/website-pages/asha-site').expect(404);
  }, 60_000);
});
