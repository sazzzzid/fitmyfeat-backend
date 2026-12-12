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

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const ID = '00000000-0000-4000-8000-000000000001';

function removedRoutes(memberId: string): Array<[Method, string]> {
  return [
    ['get', '/classes'],
    ['post', '/classes'],
    ['patch', `/classes/${ID}`],
    ['put', `/classes/${ID}/schedule`],
    ['get', '/class-sessions?day=2026-11-30'],
    ['get', `/class-sessions/${ID}/bookings`],
    ['post', `/class-sessions/${ID}/bookings`],
    ['post', `/class-bookings/${ID}/approve`],
    ['post', `/class-bookings/${ID}/cancel`],
    ['patch', `/class-bookings/${ID}`],
    ['get', '/classes/reports?from=2026-11-01&to=2026-11-30'],

    ['get', '/exercises'],
    ['post', '/exercises'],
    ['patch', `/exercises/${ID}`],
    ['post', `/exercises/${ID}/media`],
    ['get', `/exercises/${ID}/media`],
    ['get', '/workout-templates'],
    ['get', `/workout-templates/${ID}`],
    ['post', '/workout-templates'],
    ['put', `/workout-templates/${ID}`],
    ['get', '/diet-templates'],
    ['get', `/diet-templates/${ID}`],
    ['post', '/diet-templates'],
    ['put', `/diet-templates/${ID}`],
    ['get', `/members/${memberId}/workout`],
    ['put', `/members/${memberId}/workout`],
    ['delete', `/members/${memberId}/workout`],
    ['get', `/members/${memberId}/diet`],
    ['put', `/members/${memberId}/diet`],
    ['delete', `/members/${memberId}/diet`],
    ['get', `/members/${memberId}/progress`],
    ['post', `/members/${memberId}/progress`],
    ['get', `/members/${memberId}/feedback`],
    ['post', `/members/${memberId}/feedback`],

    ['get', '/equipment'],
    ['post', '/equipment'],
    ['get', `/equipment/${ID}`],
    ['patch', `/equipment/${ID}`],
    ['post', `/equipment/${ID}/schedules`],
    ['post', `/equipment/${ID}/repairs`],
    ['post', `/maintenance-schedules/${ID}/complete`],
    ['get', '/suppliers'],
    ['post', '/suppliers'],
    ['patch', `/suppliers/${ID}`],
    ['get', '/inventory'],
    ['post', '/inventory'],
    ['get', `/inventory/${ID}`],
    ['patch', `/inventory/${ID}`],
    ['post', `/inventory/${ID}/stock`],
    ['get', '/inventory/alerts'],
    ['get', '/purchases'],
    ['post', '/purchases'],

    ['get', '/member-app'],
    ['put', '/member-app/branding'],
    ['put', '/member-app/modules'],
    ['put', '/member-app/workout'],
    ['put', '/member-app/diet'],
    ['put', '/member-app/membership'],
    ['put', '/member-app/attendance'],
    ['put', '/member-app/content'],
    ['get', '/member-app/accounts'],
    ['post', `/member-app/accounts/${memberId}/enable`],
    ['post', `/member-app/accounts/${memberId}/disable`],
    ['get', '/member-app/announcements'],
    ['post', '/member-app/announcements'],
    ['patch', `/member-app/announcements/${ID}`],
    ['get', '/member-app/notifications'],
    ['post', '/member-app/notifications'],
    ['get', '/member-app/messages'],
    ['post', '/member-app/messages'],
  ];
}

describe('removed classes, workout and diet, inventory, and member app routes', () => {
  let platform: GymPlatform;

  const server = () => platform.app.getHttpServer();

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

  it('answers every removed route with a route-not-found 404, even for an active gym owner', async () => {
    const owner = await activeGymOwner(platform, 'removed-routes@gym.test');
    const plan = await platform.prisma.plan.findUniqueOrThrow({
      where: { code: 'pro' },
    });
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
    const member = await postMember(server(), owner.token, {
      fullName: 'Asha Rao',
      contact: '555-0100',
    }).expect(201);
    const memberId = member.body.id as string;

    for (const [method, path] of removedRoutes(memberId)) {
      const response = await request(server())
        [method](path)
        .set({ Authorization: `Bearer ${owner.token}` })
        .send({});
      expect({
        method,
        path,
        status: response.status,
        body: response.body,
      }).toEqual({
        method,
        path,
        status: 404,
        body: {
          statusCode: 404,
          message: `Cannot ${method.toUpperCase()} ${path}`,
        },
      });
    }
  }, 120_000);

  it('keeps member-support feedback, the member record, the overview, and the report working', async () => {
    const owner = await activeGymOwner(platform, 'kept-routes@gym.test');
    const as = { Authorization: `Bearer ${owner.token}` };
    await request(server()).get('/member-support/feedback').set(as).expect(200);
    await request(server()).get('/gym/overview').set(as).expect(200);
    await request(server())
      .get('/gym-finance/ledger')
      .query({ from: '2026-11-01', to: '2026-11-30' })
      .set(as)
      .expect(200);
  }, 60_000);
});
