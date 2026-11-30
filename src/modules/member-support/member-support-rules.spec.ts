import { describe, expect, it } from 'vitest';
import { parseIssue, parseIssueUpdate } from './member-support-rules.js';

describe('member support rules', () => {
  it('accepts a complaint and rejects resolving through a status edit', () => {
    const memberId = '11111111-1111-4111-8111-111111111111';
    expect(parseIssue({ memberId, kind: 'complaint', subject: 'Noise', body: 'The music is loud.' }).priority).toBe('normal');
    expect(() => parseIssueUpdate({ status: 'resolved' })).toThrow('Support values are not valid');
  });
});
