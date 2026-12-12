export const HEALTH_LIVE_PATH = '/health/live';
export const HEALTH_READY_PATH = '/health/ready';
/** Kept for one release so older deploy scripts and monitors keep working. Remove after that. */
export const LEGACY_HEALTH_PATH = '/';

export const DATABASE_UNAVAILABLE = 'Database is not reachable';
export const READY_TIMEOUT_MS = 2_000;

const HEALTH_PATHS = new Set([
  HEALTH_LIVE_PATH,
  HEALTH_READY_PATH,
  LEGACY_HEALTH_PATH,
]);

/** Health routes skip maintenance mode and rate limiting. */
export function isHealthPath(path: string): boolean {
  return HEALTH_PATHS.has(path);
}
