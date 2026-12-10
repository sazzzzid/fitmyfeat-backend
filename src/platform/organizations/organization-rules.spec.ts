import { describe, expect, it } from 'vitest';
import { informationIsComplete, statusAfter } from './organization-rules.js';

describe('organization status changes', () => {
  it('allows the tenant lifecycle and rejects the other jumps', () => {
    expect(statusAfter('pending', 'activate')).toBe('active');
    expect(statusAfter('active', 'deactivate')).toBe('inactive');
    expect(statusAfter('active', 'suspend')).toBe('suspended');
    expect(statusAfter('suspended', 'restore')).toBe('active');
    expect(statusAfter('inactive', 'restore')).toBe('active');
    expect(statusAfter('archived', 'restore')).toBe('active');
    expect(statusAfter('inactive', 'archive')).toBe('archived');
    expect(statusAfter('active', 'archive')).toBeNull();
    expect(statusAfter('pending', 'suspend')).toBeNull();
    expect(statusAfter('setup_in_progress', 'activate')).toBeNull();
    expect(statusAfter('suspended', 'deactivate')).toBeNull();
  });

  it('requires the five setup fields before verification', () => {
    const complete = {
      gymName: 'Iron',
      address: '1 Main',
      contact: '555',
      timing: '9-5',
      logoValue: '/uploads/gym-logos/gym.png',
    };
    expect(informationIsComplete(complete)).toBe(true);
    expect(informationIsComplete({ ...complete, logoValue: null })).toBe(false);
  });
});
