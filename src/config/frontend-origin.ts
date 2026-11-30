const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'admin',
  'api',
  'stage-api',
  'staging',
  'staging-api',
  'app-stage',
  'admin-stage',
  'mail',
  'static',
  'cdn',
]);

const LOCAL_ORIGINS = new Set([
  'http://localhost:3001',
  'http://127.0.0.1:3001',
]);

export function isAllowedFrontendOrigin(
  origin: string | undefined,
  configuredOrigin: string,
): boolean {
  if (!origin) {
    return true;
  }
  if (origin === configuredOrigin || LOCAL_ORIGINS.has(origin)) {
    return true;
  }

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.hostname;
  if (url.protocol === 'http:' && url.port === '3001') {
    const local = /^([a-z0-9-]+)\.localhost$/.exec(host);
    return local !== null && !RESERVED_SUBDOMAINS.has(local[1]);
  }
  if (url.protocol !== 'https:' || url.port !== '') {
    return false;
  }

  if (
    host === 'fitmyfeat.com' ||
    host === 'www.fitmyfeat.com' ||
    host === 'app.fitmyfeat.com' ||
    host === 'admin.fitmyfeat.com' ||
    host === 'app-stage.fitmyfeat.com' ||
    host === 'admin-stage.fitmyfeat.com'
  ) {
    return true;
  }

  const match = /^([a-z0-9-]+)\.fitmyfeat\.com$/.exec(host);
  if (!match || RESERVED_SUBDOMAINS.has(match[1])) {
    return false;
  }
  return true;
}
