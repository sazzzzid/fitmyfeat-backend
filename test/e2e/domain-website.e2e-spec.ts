import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('domain and website administration', () => {
  let platform: GymPlatform;
  let admin: string;

  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
    admin = await adminToken(platform.app);
  });

  afterAll(async () => {
    await platform.app.close();
  });

  it('configures the SaaS domain, a gym subdomain, and a template', async () => {
    const settings = await request(server())
      .put('/website/settings')
      .set(as(admin))
      .send({ apexDomain: 'your.com', siteName: 'FitMyFeat', supportEmail: 'help@your.com' })
      .expect(200);
    expect(settings.body).toEqual({
      apexDomain: 'your.com',
      siteName: 'FitMyFeat',
      supportEmail: 'help@your.com',
    });

    const templates = await request(server()).get('/website/templates').set(as(admin)).expect(200);
    expect(templates.body.templates.map((template: { code: string }) => template.code)).toEqual([
      'classic',
      'compact',
      'studio',
    ]);

    const { token, gymId } = await activeGymOwner(platform, 'domain@gym.test');
    await request(server())
      .put(`/organizations/${gymId}/website/subdomain`)
      .set(as(admin))
      .send({ subdomain: 'gym-a' })
      .expect(200);
    const activated = await request(server())
      .post(`/organizations/${gymId}/website/subdomain/activate`)
      .set(as(admin))
      .expect(200);
    expect(activated.body).toMatchObject({
      hostname: 'gym-a.your.com',
      subdomainActive: true,
      ssl: { subdomain: 'active', custom: 'none' },
      dns: { subdomain: { type: 'CNAME', host: 'gym-a', value: 'your.com' } },
    });

    const published = await request(server())
      .patch(`/organizations/${gymId}/website`)
      .set(as(admin))
      .send({ published: true, templateCode: 'classic' })
      .expect(200);
    expect(published.body).toMatchObject({ published: true, templateCode: 'classic' });
    await request(server()).delete('/website/templates/classic').set(as(admin)).expect(409);

    await request(server())
      .put(`/organizations/${gymId}/website/domain`)
      .set(as(admin))
      .send({ domain: 'iron.example' })
      .expect(409);

    await request(server())
      .get(`/organizations/${gymId}/website`)
      .set(as(token))
      .expect(403);
  }, 60_000);

  it('verifies a custom domain only when the TXT record matches', async () => {
    await request(server())
      .put('/website/settings')
      .set(as(admin))
      .send({ apexDomain: 'your.com' })
      .expect(200);
    await request(server())
      .patch('/plans/basic')
      .set(as(admin))
      .send({
        name: 'Basic',
        priceMonthlyPaise: 49_900,
        trialDays: 0,
        featureFlags: ['custom_domain'],
        maxMembers: 100,
        maxStaff: 2,
        maxBranches: 1,
        isActive: true,
      })
      .expect(200);
    const { gymId } = await activeGymOwner(platform, 'custom@gym.test');
    await request(server())
      .post(`/organizations/${gymId}/subscription`)
      .set(as(admin))
      .send({ planCode: 'basic' })
      .expect(201);
    const mapped = await request(server())
      .put(`/organizations/${gymId}/website/domain`)
      .set(as(admin))
      .send({ domain: 'iron.example' })
      .expect(200);
    expect(mapped.body.dns.custom.txt).toMatchObject({
      type: 'TXT',
      host: '_fitmyfeat.iron.example',
    });
    expect(mapped.body.ssl.custom).toBe('pending');
    await request(server())
      .post(`/organizations/${gymId}/website/domain/verify`)
      .set(as(admin))
      .expect(409);
    await request(server())
      .post(`/organizations/${gymId}/website/domain/activate`)
      .set(as(admin))
      .expect(409);
    const removed = await request(server())
      .delete(`/organizations/${gymId}/website/domain`)
      .set(as(admin))
      .expect(200);
    expect(removed.body.customDomain).toBeNull();
  }, 60_000);
});
