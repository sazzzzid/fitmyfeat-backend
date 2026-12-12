import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';

const SESSION_REQUIRED = {
  statusCode: 401,
  message: 'Authenticated_Session is required',
};

function setCookie(response: request.Response): string {
  const raw = response.headers['set-cookie'] as unknown;
  const values = Array.isArray(raw)
    ? (raw as string[])
    : typeof raw === 'string'
      ? [raw]
      : [];
  return values.find((value) => value.startsWith('shark.access-token=')) ?? '';
}

describe('BE-P0-05 sign-out and session revocation', () => {
  let platform: GymPlatform;
  const server = () => platform.app.getHttpServer();
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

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

  async function owner(email: string) {
    await request(server())
      .post('/auth/register')
      .send({ email, password: 'Session-Test-Pass-1' })
      .expect(201);
    return signIn(platform.app, email, 'Session-Test-Pass-1');
  }

  it('AC1: a token copied before sign-out stops working, whether sign-out used the Bearer header or the cookie', async () => {
    const viaBearer = await owner('bearer@gym.test');
    await request(server()).get('/auth/me').set(bearer(viaBearer)).expect(200);
    const out = await request(server())
      .post('/auth/sign-out')
      .set(bearer(viaBearer))
      .expect(204);
    expect(setCookie(out)).toMatch(/Max-Age=0/i);
    await request(server())
      .get('/auth/me')
      .set(bearer(viaBearer))
      .expect(401)
      .expect(SESSION_REQUIRED);

    const viaCookie = await owner('cookie@gym.test');
    await request(server())
      .post('/auth/sign-out')
      .set('Cookie', `shark.access-token=${viaCookie}`)
      .expect(204);
    await request(server())
      .get('/auth/me')
      .set(bearer(viaCookie))
      .expect(401)
      .expect(SESSION_REQUIRED);
    const sessions = await platform.prisma.userSession.findMany({
      where: {
        user: { email: { in: ['bearer@gym.test', 'cookie@gym.test'] } },
      },
    });
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('signs out only the session in the request, not the account’s other sessions', async () => {
    const first = await owner('two@gym.test');
    const second = await signIn(
      platform.app,
      'two@gym.test',
      'Session-Test-Pass-1',
    );
    await request(server())
      .post('/auth/sign-out')
      .set(bearer(first))
      .expect(204);
    await request(server()).get('/auth/me').set(bearer(first)).expect(401);
    await request(server()).get('/auth/me').set(bearer(second)).expect(200);
  });

  it('stays idempotent: no token, a garbage token, or a repeat sign-out all return 204 and clear the cookie', async () => {
    const empty = await request(server()).post('/auth/sign-out').expect(204);
    expect(setCookie(empty)).toMatch(/Max-Age=0/i);
    await request(server())
      .post('/auth/sign-out')
      .set(bearer('not-a-token'))
      .expect(204);
    await request(server())
      .post('/auth/sign-out')
      .set('Cookie', 'shark.access-token=garbage')
      .expect(204);
    const token = await owner('repeat@gym.test');
    await request(server())
      .post('/auth/sign-out')
      .set(bearer(token))
      .expect(204);
    await request(server())
      .post('/auth/sign-out')
      .set(bearer(token))
      .expect(204);
  });

  it('AC2: disabling a staff member revokes their open sessions', async () => {
    const gym = await activeGymOwner(platform, 'staff-owner@gym.test');
    const plan = await platform.prisma.plan.findUniqueOrThrow({
      where: { code: 'pro' },
    });
    await platform.prisma.subscription.create({
      data: {
        gymId: gym.gymId,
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
    const created = await request(server())
      .post('/staff')
      .set(bearer(gym.token))
      .send({
        email: 'desk@gym.test',
        password: 'staff-password',
        fullName: 'Desk Staff',
        title: 'reception',
        template: 'Staff',
      })
      .expect(201);
    const staffToken = await signIn(
      platform.app,
      'desk@gym.test',
      'staff-password',
    );
    await request(server()).get('/auth/me').set(bearer(staffToken)).expect(200);
    await request(server())
      .post(`/staff/${created.body.id}/disable`)
      .set(bearer(gym.token))
      .expect(200);
    await request(server())
      .get('/auth/me')
      .set(bearer(staffToken))
      .expect(401)
      .expect(SESSION_REQUIRED);
    await request(server()).get('/members').set(bearer(staffToken)).expect(401);
  });

  it('AC3: a validly signed token without a session id is rejected', async () => {
    await owner('nosid@gym.test');
    const user = await platform.prisma.userAccount.findFirstOrThrow({
      where: { email: 'nosid@gym.test' },
    });
    const forged = await platform.app
      .get(JwtService)
      .signAsync({ sub: user.id });
    await request(server())
      .get('/auth/me')
      .set(bearer(forged))
      .expect(401)
      .expect(SESSION_REQUIRED);
    const badSid = await platform.app
      .get(JwtService)
      .signAsync({ sub: user.id, sid: 'not-a-uuid' });
    await request(server())
      .get('/auth/me')
      .set(bearer(badSid))
      .expect(401)
      .expect(SESSION_REQUIRED);
  });
});

describe('BE-P0-05 AC4: RETURN_ACCESS_TOKEN_IN_BODY=false', () => {
  let platform: GymPlatform;
  const previous = process.env.RETURN_ACCESS_TOKEN_IN_BODY;

  beforeAll(async () => {
    await applyMigrations();
    process.env.RETURN_ACCESS_TOKEN_IN_BODY = 'false';
    platform = await createGymPlatform();
  });

  afterAll(async () => {
    await platform.app.close();
    if (previous === undefined) {
      delete process.env.RETURN_ACCESS_TOKEN_IN_BODY;
    } else {
      process.env.RETURN_ACCESS_TOKEN_IN_BODY = previous;
    }
  });

  it('returns an empty body and still sets the cookie, which authenticates', async () => {
    await resetPlatform(platform);
    const server = platform.app.getHttpServer();
    await request(server)
      .post('/auth/register')
      .send({ email: 'cookie-only@gym.test', password: 'Session-Test-Pass-1' })
      .expect(201);
    const signedIn = await request(server)
      .post('/auth/sign-in')
      .send({ email: 'cookie-only@gym.test', password: 'Session-Test-Pass-1' })
      .expect(200);
    expect(signedIn.body).toEqual({});
    const cookie = setCookie(signedIn).split(';')[0]!;
    expect(cookie).toMatch(/^shark\.access-token=.+/);
    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.email).toBe('cookie-only@gym.test');
    // Bearer still works for non-browser clients.
    const token = decodeURIComponent(
      cookie.slice('shark.access-token='.length),
    );
    await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
