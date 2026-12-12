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

/**
 * Every access token a request carries: the Bearer header and the cookie.
 * Sign-out revokes the session of each one, since the cookie is cleared even
 * when a Bearer token is the one that authenticates.
 */
export function readAccessTokens(headers: {
  authorization?: string | undefined;
  cookie?: string | undefined;
}): string[] {
  const tokens: string[] = [];
  const bearer = /^Bearer\s+(\S+)$/i.exec(headers.authorization?.trim() ?? '');
  if (bearer?.[1]) {
    tokens.push(bearer[1]);
  }
  const cookie = readAccessCookie(headers.cookie);
  if (cookie && !tokens.includes(cookie)) {
    tokens.push(cookie);
  }
  return tokens;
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
