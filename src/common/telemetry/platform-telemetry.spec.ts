import { describe, expect, it } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { ApiUsageMiddleware } from './api-usage.middleware.js';
import {
  readApiUsage,
  readRecentErrors,
  resetPlatformTelemetry,
} from './platform-telemetry.js';

describe('platform telemetry', () => {
  it('counts successes, client errors, and the newest server errors', () => {
    resetPlatformTelemetry();
    const middleware = new ApiUsageMiddleware();
    finish(middleware, 200, 'GET', '/dashboard');
    finish(middleware, 403, 'GET', '/dashboard/operations');
    finish(middleware, 500, 'POST', '/gyms');
    finish(middleware, 500, 'GET', `/owners?email=hidden@gym.test`);

    expect(readApiUsage()).toMatchObject({
      scope: 'process',
      totalRequests: 4,
      successCount: 1,
      clientErrorCount: 1,
      serverErrorCount: 2,
    });
    const recent = readRecentErrors();
    expect(recent).toHaveLength(2);
    expect(recent[0]).toMatchObject({
      statusCode: 500,
      method: 'GET',
      path: '/owners',
    });
    expect(recent[0]?.path).not.toContain('hidden@gym.test');
    expect(JSON.stringify(recent)).not.toContain('Unexpected');
  });

  it('keeps at most 20 server errors', () => {
    resetPlatformTelemetry();
    const middleware = new ApiUsageMiddleware();
    for (let index = 0; index < 25; index += 1) {
      finish(middleware, 500, 'GET', `/err/${index}`);
    }
    const recent = readRecentErrors();
    expect(recent).toHaveLength(20);
    expect(recent[0]?.path).toBe('/err/24');
    expect(recent[19]?.path).toBe('/err/5');
  });
});

function finish(
  middleware: ApiUsageMiddleware,
  statusCode: number,
  method: string,
  path: string,
): void {
  let onFinish: (() => void) | undefined;
  const request = { method, path } as Request;
  const response = {
    statusCode,
    on: (event: string, listener: () => void) => {
      if (event === 'finish') {
        onFinish = listener;
      }
      return response;
    },
  } as unknown as Response;
  middleware.use(request, response, (() => undefined) as NextFunction);
  onFinish?.();
}
