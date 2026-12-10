import type { CookieOptions } from 'express';
import { ACCESS_TOKEN_MAX_AGE_SECONDS } from '../../config/access-token.js';

export { ACCESS_TOKEN_MAX_AGE_SECONDS };
export const ACCESS_COOKIE = 'shark.access-token';

export function accessCookieOptions(
  maxAge = ACCESS_TOKEN_MAX_AGE_SECONDS * 1000,
): CookieOptions {
  const options: CookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
  const domain = cookieDomain();
  if (domain !== undefined) {
    options.domain = domain;
  }
  return options;
}

function cookieDomain(): string | undefined {
  const raw = process.env.COOKIE_DOMAIN;
  if (raw === undefined) {
    return undefined;
  }
  const domain = raw.trim();
  return domain === '' ? undefined : domain;
}

export function readAccessCookie(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() !== ACCESS_COOKIE) {
      continue;
    }
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}
