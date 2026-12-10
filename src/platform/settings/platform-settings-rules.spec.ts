import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  SETTINGS_INVALID,
  isRateLimited,
  parseSettingsUpdate,
} from './platform-settings-rules.js';

describe('platform settings', () => {
  it('accepts a partial configuration', () => {
    expect(
      parseSettingsUpdate({
        environmentLabel: 'staging',
        locale: 'hi',
        timeZone: 'Asia/Kolkata',
        primaryColor: '#AABBCC',
        sessionMinutes: 30,
      }),
    ).toEqual({
      environmentLabel: 'staging',
      locale: 'hi',
      timeZone: 'Asia/Kolkata',
      primaryColor: '#aabbcc',
      sessionMinutes: 30,
    });
  });

  it('rejects an unknown timezone and an empty update', () => {
    expect(() => parseSettingsUpdate({ timeZone: 'Mars/Base' })).toThrow(BadRequestException);
    expect(() => parseSettingsUpdate({ timeZone: 'Mars/Base' })).toThrow(SETTINGS_INVALID);
    expect(() => parseSettingsUpdate({})).toThrow(SETTINGS_INVALID);
  });

  it('limits only after the configured count', () => {
    expect(isRateLimited(1, 0)).toBe(false);
    expect(isRateLimited(2, 2)).toBe(false);
    expect(isRateLimited(3, 2)).toBe(true);
  });
});
