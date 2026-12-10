import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readLogoStorage } from './gym-logo.js';

describe('readLogoStorage', () => {
  it('sums regular files and treats a missing directory as empty', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gym-logos-'));
    await writeFile(join(directory, 'one.png'), Buffer.from('abc'));
    await writeFile(join(directory, 'two.png'), Buffer.from('de'));
    await expect(readLogoStorage(directory)).resolves.toEqual({
      bytes: 5,
      fileCount: 2,
    });
    await expect(
      readLogoStorage(join(directory, 'missing')),
    ).resolves.toEqual({ bytes: 0, fileCount: 0 });
  });
});