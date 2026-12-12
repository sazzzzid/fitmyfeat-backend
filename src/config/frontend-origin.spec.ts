import { describe, expect, it } from 'vitest';
import { isAllowedFrontendOrigin } from './frontend-origin.js';

describe('frontend origin', () => {
  const configured = 'http://localhost:3001';

  it('allows requests with no browser origin', () => {
    expect(isAllowedFrontendOrigin(undefined, configured)).toBe(true);
  });

  it('allows the configured origin and the local app', () => {
    expect(isAllowedFrontendOrigin('http://localhost:3001', configured)).toBe(
      true,
    );
    expect(
      isAllowedFrontendOrigin(
        'https://preview.example.com',
        'https://preview.example.com',
      ),
    ).toBe(true);
  });

  it('allows the product sites and a gym hostname', () => {
    expect(
      isAllowedFrontendOrigin('https://app.fitmyfeat.com', configured),
    ).toBe(true);
    expect(
      isAllowedFrontendOrigin('https://admin.fitmyfeat.com', configured),
    ).toBe(true);
    expect(
      isAllowedFrontendOrigin('https://app-stage.fitmyfeat.com', configured),
    ).toBe(true);
    expect(
      isAllowedFrontendOrigin('https://admin-stage.fitmyfeat.com', configured),
    ).toBe(true);
    expect(
      isAllowedFrontendOrigin('https://dolewalagym.fitmyfeat.com', configured),
    ).toBe(true);
  });

  it('rejects the api hosts and other sites', () => {
    expect(
      isAllowedFrontendOrigin('https://api.fitmyfeat.com', configured),
    ).toBe(false);
    expect(
      isAllowedFrontendOrigin('https://stage-api.fitmyfeat.com', configured),
    ).toBe(false);
    expect(isAllowedFrontendOrigin('https://evil.com', configured)).toBe(false);
    expect(
      isAllowedFrontendOrigin('http://app.fitmyfeat.com', configured),
    ).toBe(false);
  });

  it('allows a local gym hostname on the dev port only', () => {
    expect(
      isAllowedFrontendOrigin('http://dolewalagym.localhost:3001', configured),
    ).toBe(true);
    expect(
      isAllowedFrontendOrigin('http://api.localhost:3001', configured),
    ).toBe(false);
    expect(
      isAllowedFrontendOrigin('http://dolewalagym.localhost:4000', configured),
    ).toBe(false);
  });
});
