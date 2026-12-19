import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Runs `git` with the arguments in the folder, and gives what it printed. It rejects when git fails. */
export function gitIn(folder: string): (args: string[]) => Promise<string> {
  return (args) =>
    new Promise((resolve, reject) => {
      execFile(
        'git',
        args,
        {
          cwd: folder,
          maxBuffer: 256 * 1024 * 1024,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        },
        (error, stdout) => (error === null ? resolve(stdout) : reject(new Error('git failed'))),
      );
    });
}

/** The token of the GitHub command-line login of the person, or nothing when there is none. */
export function githubLoginToken(): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile('gh', ['auth', 'token'], { timeout: 10_000 }, (error, stdout) => {
      const token = stdout.trim();
      resolve(error === null && token !== '' ? token : undefined);
    });
  });
}

/** The cache file in the git-ignored folder `.agent-factory/` of the project. The folder is made when something is written. */
export function cacheFileIn(project: string): {
  read: () => string | undefined;
  write: (text: string) => void;
} {
  const folder = join(project, '.agent-factory');
  const file = join(folder, 'cache.json');
  return {
    read: () => {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return undefined;
      }
    },
    write: (text) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, text);
    },
  };
}
