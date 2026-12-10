import { describe, expect, it } from 'vitest';
import { RECORD_INVALID, csvCell, parseImport, parseTags } from './member-record-rules.js';

describe('member record rules', () => {
  it('accepts unique tags and a small import', () => {
    expect(parseTags(['Morning', 'Ladies'])).toEqual(['Morning', 'Ladies']);
    expect(parseImport({
      members: [{ fullName: 'Asha', contact: '555', gender: 'female' }],
    })).toEqual([
      { fullName: 'Asha', contact: '555', gender: 'female', notes: null, tags: [], allowDuplicateContact: false },
    ]);
  });

  it('rejects a bad tag and escapes a csv cell', () => {
    expect(() => parseTags(['ok', 'ok'])).toThrow(RECORD_INVALID);
    expect(() => parseImport({ members: [{ fullName: 'Asha', contact: '555' }] })).toThrow(RECORD_INVALID);
    expect(csvCell('=cmd')).toBe("'=cmd");
    expect(csvCell('Ann, Rao')).toBe('"Ann, Rao"');
  });
});
