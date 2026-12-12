import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, it, vi } from 'vitest';
import { DATABASE_UNAVAILABLE } from '../../src/infrastructure/health/health-paths.js';
import {
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from '../helpers/gym-platform.js';

describe('BE-P1-01 health and readiness', () => {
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

  it('answers live and ready without a token, and keeps GET / as an alias', async () => {
    await request(server())
      .get('/health/live')
      .expect(200)
      .expect({ status: 'ok' });
    await request(server())
      .get('/health/ready')
      .expect(200)
      .expect({ status: 'ok' });
    await request(server()).get('/').expect(200).expect('Hello World!');
  });

  it('stays up in maintenance mode while other routes return 503', async () => {
    const { token } = await activeGymOwner(platform, 'health@gym.test');
    await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({ maintenance: true, maintenanceMessage: 'Down for setup' })
      .expect(200);
    await request(server()).get('/gyms/me').set(as(token)).expect(503);
    await request(server())
      .get('/health/live')
      .expect(200)
      .expect({ status: 'ok' });
    await request(server())
      .get('/health/ready')
      .expect(200)
      .expect({ status: 'ok' });
    await request(server()).get('/').expect(200);
  });

  it('is never rate limited', async () => {
    await request(server())
      .patch('/platform-settings')
      .set(as(admin))
      .send({ rateLimitPerMinute: 1 })
      .expect(200);
    for (let index = 0; index < 5; index += 1) {
      await request(server()).get('/health/live').expect(200);
      await request(server()).get('/health/ready').expect(200);
    }
  });

  it('reports not ready when the database does not answer', async () => {
    const spy = vi
      .spyOn(platform.prisma, '$queryRaw')
      .mockRejectedValueOnce(new Error('connection refused'));
    try {
      await request(server())
        .get('/health/ready')
        .expect(503)
        .expect({ statusCode: 503, message: DATABASE_UNAVAILABLE });
      await request(server()).get('/health/live').expect(200);
    } finally {
      spy.mockRestore();
    }
    await request(server()).get('/health/ready').expect(200);
  });
});
