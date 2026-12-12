import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../persistence/prisma/prisma.service.js';
import { HealthController } from './health.controller.js';
import { DATABASE_UNAVAILABLE, isHealthPath } from './health-paths.js';
import { HealthService } from './health.service.js';

async function controllerWith(queryRaw: () => Promise<unknown>) {
  const prisma = { $queryRaw: vi.fn(queryRaw) };
  const app: TestingModule = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [HealthService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return {
    controller: app.get(HealthController),
    service: app.get(HealthService),
    prisma,
  };
}

describe('HealthController', () => {
  it('keeps GET / as the legacy alias', async () => {
    const { controller } = await controllerWith(async () => [
      { '?column?': 1 },
    ]);
    expect(controller.getHello()).toBe('Hello World!');
  });

  it('answers live without touching the database', async () => {
    const { controller, prisma } = await controllerWith(async () => [
      { '?column?': 1 },
    ]);
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('answers ready when SELECT 1 succeeds', async () => {
    const { controller, prisma } = await controllerWith(async () => [
      { '?column?': 1 },
    ]);
    await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('returns 503 when the database fails', async () => {
    const { controller } = await controllerWith(async () => {
      throw new Error('connection refused');
    });
    await expect(controller.ready()).rejects.toThrow(
      new ServiceUnavailableException(DATABASE_UNAVAILABLE),
    );
  });

  it('returns 503 when the database does not answer within the timeout', async () => {
    const { service } = await controllerWith(
      () => new Promise(() => undefined),
    );
    await expect(service.ready(20)).rejects.toThrow(
      new ServiceUnavailableException(DATABASE_UNAVAILABLE),
    );
  });
});

describe('isHealthPath', () => {
  it('matches only the health routes and the legacy alias', () => {
    expect(isHealthPath('/health/live')).toBe(true);
    expect(isHealthPath('/health/ready')).toBe(true);
    expect(isHealthPath('/')).toBe(true);
    expect(isHealthPath('/health')).toBe(false);
    expect(isHealthPath('/health/live/x')).toBe(false);
    expect(isHealthPath('/auth/sign-in')).toBe(false);
  });
});
