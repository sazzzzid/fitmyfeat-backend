import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { TINY_PNG } from '../helpers/tiny-png.js';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('member records', () => {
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

  it('stores status, tags, a note, an import, and a branch transfer', async () => {
    const owner = await activeGymOwner(platform, 'members-owner@gym.test');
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
    const created = await postMember(server(), owner.token, {
      fullName: 'Asha Rao',
      contact: '555-0100',
      gender: 'female',
      tags: ['Morning'],
    }).expect(201);
    expect(created.body.imageValue).toMatch(/^\/uploads\/member-images\/.+\.png$/);
    const replaced = await request(server())
      .patch(`/members/${created.body.id}`)
      .set(as(owner.token))
      .attach('image', TINY_PNG, { filename: 'member.png', contentType: 'image/png' })
      .expect(200);
    expect(replaced.body.imageValue).toBe(created.body.imageValue);
    expect(created.body).toMatchObject({
      fullName: 'Asha Rao',
      gender: 'female',
      accountStatus: 'active',
      tags: ['Morning'],
      branchId: null,
    });

    const listed = await request(server())
      .get('/members')
      .query({ q: 'asha', tag: 'Morning', accountStatus: 'active' })
      .set(as(owner.token))
      .expect(200);
    expect(listed.body.members).toHaveLength(1);

    const inactive = await request(server())
      .post(`/members/${created.body.id}/deactivate`)
      .set(as(owner.token))
      .expect(200);
    expect(inactive.body.accountStatus).toBe('inactive');

    const note = await request(server())
      .post(`/members/${created.body.id}/notes`)
      .set(as(owner.token))
      .send({ body: 'Prefers morning classes' })
      .expect(201);
    expect(note.body.body).toBe('Prefers morning classes');

    const history = await request(server())
      .get(`/members/${created.body.id}/history`)
      .set(as(owner.token))
      .expect(200);
    expect(history.body.events.map((event: { kind: string }) => event.kind)).toEqual(
      expect.arrayContaining(['registered', 'status', 'note']),
    );

    await request(server())
      .post('/members/import')
      .set(as(owner.token))
      .send({ members: [{ fullName: 'Bea', contact: '555-0101', gender: 'male' }] })
      .expect(201);

    const exported = await request(server())
      .get('/members/export')
      .set(as(owner.token))
      .expect(200);
    expect(exported.text).toContain('Bea');
    expect(exported.text).not.toContain('Paise');

    await request(server())
      .post(`/members/${created.body.id}/transfer`)
      .set(as(owner.token))
      .send({ branchId: '11111111-1111-4111-8111-111111111111' })
      .expect(409);
    const branch = await platform.prisma.gymBranch.create({
      data: { gymId: owner.gymId, name: 'North', address: '2 Side Street' },
    });
    const moved = await request(server())
      .post(`/members/${created.body.id}/transfer`)
      .set(as(owner.token))
      .send({ branchId: branch.id })
      .expect(200);
    expect(moved.body.branch).toMatchObject({ id: branch.id, name: 'North' });

    const document = await request(server())
      .post(`/members/${created.body.id}/documents`)
      .set(as(owner.token))
      .attach('document', Buffer.from('%PDF-1.4\n'), { filename: 'id.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(document.body).toMatchObject({ fileName: 'id.pdf', contentType: 'application/pdf' });
  }, 60_000);
});
