import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitIn } from './local-machine.js';

describe('gitIn', () => {
  it('gives what git printed', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'git-in-'));
    execFileSync('git', ['init', '--quiet'], { cwd: folder });

    expect(await gitIn(folder)(['rev-parse', '--is-inside-work-tree'])).toBe('true\n');
  });

  it('rejects with the first line git wrote on its standard error', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'git-in-'));

    await expect(gitIn(folder)(['rev-parse', 'HEAD'])).rejects.toThrow(
      /^git failed: fatal: not a git repository/,
    );
  });

  it('leaves the user and the password of an address out of the message', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'git-in-'));
    execFileSync('git', ['init', '--quiet'], { cwd: folder });

    const failure = gitIn(folder)(['fetch', 'https://ana:ghp_secret@127.0.0.1:1/acme/shop.git']);

    await expect(failure).rejects.toThrow(/^git failed: .*https:\/\/127\.0\.0\.1:1\/acme\/shop/);
    await expect(failure).rejects.not.toThrow(/ghp_secret/);
  });
});
