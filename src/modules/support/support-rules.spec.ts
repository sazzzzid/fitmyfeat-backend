import { describe, expect, it } from 'vitest';
import {
  SUPPORT_INVALID,
  feedbackChangeAllowed,
  isSupportStaff,
  parseTicketUpdate,
} from './support-rules.js';

describe('support rules', () => {
  it('treats platform and support roles as support staff', () => {
    expect(isSupportStaff({ supportAccess: true, platformAccess: false })).toBe(true);
    expect(isSupportStaff({ supportAccess: false, platformAccess: true })).toBe(true);
    expect(isSupportStaff({ supportAccess: false, platformAccess: false })).toBe(false);
  });

  it('rejects an assigned status from the priority update', () => {
    expect(parseTicketUpdate({ priority: 'urgent', status: 'resolved' })).toEqual({
      priority: 'urgent',
      status: 'resolved',
    });
    expect(() => parseTicketUpdate({ status: 'assigned' })).toThrow(SUPPORT_INVALID);
    expect(feedbackChangeAllowed('new', 'reviewed')).toBe(true);
    expect(feedbackChangeAllowed('archived', 'reviewed')).toBe(false);
  });
});
