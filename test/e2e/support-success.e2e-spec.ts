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

describe('support and customer success', () => {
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

  it('tracks a gym ticket, onboarding, and customer-success records', async () => {
    const owner = await activeGymOwner(platform, 'support-owner@gym.test');
    await request(server()).get('/support/tickets').set(as(owner.token)).expect(403);
    const me = await request(server()).get('/auth/me').set(as(admin)).expect(200);
    const ownerMe = await request(server()).get('/auth/me').set(as(owner.token)).expect(200);

    const ticket = await request(server())
      .post('/support/tickets')
      .set(as(admin))
      .send({ gymId: owner.gymId, subject: 'Door reader', body: 'The reader stays offline', priority: 'high' })
      .expect(201);
    await request(server())
      .patch(`/support/tickets/${ticket.body.id}`)
      .set(as(admin))
      .send({ priority: 'urgent' })
      .expect(200);
    await request(server())
      .post(`/support/tickets/${ticket.body.id}/assign`)
      .set(as(admin))
      .send({ assigneeUserId: ownerMe.body.id })
      .expect(409);
    const assigned = await request(server())
      .post(`/support/tickets/${ticket.body.id}/assign`)
      .set(as(admin))
      .send({ assigneeUserId: me.body.id })
      .expect(200);
    expect(assigned.body.status).toBe('assigned');
    const note = await request(server())
      .post(`/support/tickets/${ticket.body.id}/notes`)
      .set(as(admin))
      .send({ body: 'Asked the owner for a photo' })
      .expect(201);
    expect(note.body.internal).toBe(true);
    await request(server())
      .patch(`/support/tickets/${ticket.body.id}`)
      .set(as(admin))
      .send({ status: 'resolved' })
      .expect(200);

    const progress = await request(server())
      .put(`/support/organizations/${owner.gymId}/onboarding`)
      .set(as(admin))
      .send({ step: 'website', status: 'done' })
      .expect(200);
    expect(progress.body.steps.find((step: { step: string }) => step.step === 'website').status).toBe('done');
    const history = await request(server())
      .get(`/support/organizations/${owner.gymId}/history`)
      .set(as(admin))
      .expect(200);
    expect(Array.isArray(history.body.entries)).toBe(true);

    const announcement = await request(server())
      .post('/support/announcements')
      .set(as(admin))
      .send({ title: 'Holiday hours', body: 'Support is open' })
      .expect(201);
    const published = await request(server())
      .post(`/support/announcements/${announcement.body.id}/publish`)
      .set(as(admin))
      .expect(200);
    expect(published.body.status).toBe('published');

    const notice = await request(server())
      .post('/support/notifications')
      .set(as(admin))
      .send({ title: 'Maintenance window', body: 'Sunday at 02:00' })
      .expect(201);
    expect(notice.body).toMatchObject({ delivery: 'recorded', sent: false });

    const release = await request(server())
      .post('/support/release-notes')
      .set(as(admin))
      .send({ version: '2026.11.29', title: 'November', body: 'Support tools' })
      .expect(201);
    await request(server()).post(`/support/release-notes/${release.body.id}/publish`).set(as(admin)).expect(200);

    await request(server())
      .post('/support/articles')
      .set(as(admin))
      .send({ code: 'door-reader', title: 'Door reader', body: 'Check the network cable.' })
      .expect(201);
    const article = await request(server())
      .patch('/support/articles/door-reader')
      .set(as(admin))
      .send({ status: 'published' })
      .expect(200);
    expect(article.body.status).toBe('published');

    const feedback = await request(server())
      .post('/support/feedback')
      .set(as(admin))
      .send({ gymId: owner.gymId, rating: 5, comment: 'Setup call was clear' })
      .expect(201);
    const reviewed = await request(server())
      .patch(`/support/feedback/${feedback.body.id}`)
      .set(as(admin))
      .send({ status: 'reviewed' })
      .expect(200);
    expect(reviewed.body.status).toBe('reviewed');
  }, 60_000);
});
