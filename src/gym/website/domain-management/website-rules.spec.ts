import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  WEBSITE_VALUES_INVALID,
  dnsGuidance,
  parseCustomDomain,
  parseSubdomain,
  sslFor,
  txtHasToken,
} from './website-rules.js';

describe('website rules', () => {
  it('builds the gym hostname and DNS instructions', () => {
    expect(dnsGuidance({
      apexDomain: 'your.com',
      subdomain: 'gym-a',
      customDomain: 'iron.example',
      verificationToken: 'ffv_token',
    })).toEqual({
      subdomain: { type: 'CNAME', host: 'gym-a', value: 'your.com' },
      custom: {
        cname: { type: 'CNAME', host: 'iron.example', value: 'gym-a.your.com' },
        txt: { type: 'TXT', host: '_fitmyfeat.iron.example', value: 'ffv_token' },
      },
    });
  });

  it('reports SSL from activation and verification', () => {
    expect(sslFor({
      apexDomain: 'your.com',
      subdomainActive: true,
      customDomain: 'iron.example',
      customVerified: false,
      customActive: false,
    })).toEqual({ subdomain: 'active', custom: 'pending' });
    expect(sslFor({
      apexDomain: 'your.com',
      subdomainActive: false,
      customDomain: 'iron.example',
      customVerified: true,
      customActive: true,
    }).custom).toBe('active');
  });

  it('rejects a reserved subdomain and a custom domain under the SaaS domain', () => {
    expect(parseSubdomain({ subdomain: 'gym-a' })).toBe('gym-a');
    expect(() => parseSubdomain({ subdomain: 'api' })).toThrow(BadRequestException);
    expect(() => parseSubdomain({ subdomain: 'api' })).toThrow(WEBSITE_VALUES_INVALID);
    expect(() => parseCustomDomain({ domain: 'gym-a.your.com' }, 'your.com', 'gym-a')).toThrow(
      WEBSITE_VALUES_INVALID,
    );
  });

  it('matches the verification token exactly', () => {
    expect(txtHasToken(['ffv_token'], 'ffv_token')).toBe(true);
    expect(txtHasToken(['other'], 'ffv_token')).toBe(false);
  });
});
