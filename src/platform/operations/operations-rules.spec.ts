import { describe, expect, it } from 'vitest';
import {
  OPERATIONS_INVALID,
  parseDeployment,
  parseRestore,
  queueSnapshot,
  redisSnapshot,
} from './operations-rules.js';

describe('operations rules', () => {
  it('reports a missing cache and an idle queue', () => {
    expect(redisSnapshot({})).toEqual({ status: 'not_configured', configured: false });
    expect(redisSnapshot({ REDIS_URL: 'redis://localhost:6379' }).configured).toBe(true);
    expect(queueSnapshot()).toMatchObject({ driver: 'none', status: 'not_configured', waiting: 0 });
  });

  it('requires the restore confirmation and a version label', () => {
    expect(() => parseRestore({ backupId: 'not-an-id', confirmation: 'RESTORE' })).toThrow(
      OPERATIONS_INVALID,
    );
    expect(
      parseDeployment({ environmentLabel: 'staging', version: '2026.11.29' }),
    ).toMatchObject({ environmentLabel: 'staging', version: '2026.11.29', note: null });
    expect(() => parseDeployment({ environmentLabel: 'dev', version: '1' })).toThrow(
      OPERATIONS_INVALID,
    );
  });
});
