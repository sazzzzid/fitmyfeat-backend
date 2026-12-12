import { afterEach, describe, expect, it } from 'vitest';
import { accessCookieOptions, readAccessTokens } from './access-cookie.js';

describe('access cookie options', () => {
  const previous = process.env.COOKIE_DOMAIN;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.COOKIE_DOMAIN;
    } else {
      process.env.COOKIE_DOMAIN = previous;
    }
  });

  it('omits Domain when COOKIE_DOMAIN is unset or blank', () => {
    delete process.env.COOKIE_DOMAIN;
    expect(accessCookieOptions()).not.toHaveProperty('domain');
    process.env.COOKIE_DOMAIN = '   ';
    expect(accessCookieOptions()).not.toHaveProperty('domain');
  });

  it('uses the same Domain, Path, Secure, and SameSite to set and clear the cookie', () => {
    process.env.COOKIE_DOMAIN = '.fitmyfeat.com';
    const set = accessCookieOptions();
    const clear = accessCookieOptions(0);
    expect(set).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      domain: '.fitmyfeat.com',
      maxAge: 3_600_000,
    });
    expect(clear).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      domain: '.fitmyfeat.com',
      maxAge: 0,
    });
  });
});

describe('readAccessTokens', () => {
  it('reads the Bearer token first and then the cookie, without duplicates', () => {
    expect(readAccessTokens({})).toEqual([]);
    expect(readAccessTokens({ authorization: 'Bearer aaa' })).toEqual(['aaa']);
    expect(readAccessTokens({ cookie: 'x=1; shark.access-token=bbb' })).toEqual(
      ['bbb'],
    );
    expect(
      readAccessTokens({
        authorization: 'bearer aaa',
        cookie: 'shark.access-token=bbb',
      }),
    ).toEqual(['aaa', 'bbb']);
    expect(
      readAccessTokens({
        authorization: 'Bearer aaa',
        cookie: 'shark.access-token=aaa',
      }),
    ).toEqual(['aaa']);
  });

  it('ignores a malformed Authorization header', () => {
    expect(readAccessTokens({ authorization: 'Basic abc' })).toEqual([]);
    expect(readAccessTokens({ authorization: 'Bearer' })).toEqual([]);
    expect(readAccessTokens({ authorization: 'Bearer a b' })).toEqual([]);
  });
});
