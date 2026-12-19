import { execFile, execFileSync } from 'node:child_process';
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
        (error, stdout, stderr) =>
          error === null ? resolve(stdout) : reject(new Error(gitFailure(stderr))),
      );
    });
}

/** `git failed: <the first line git wrote on its standard error>`, without the user and password of an address. */
function gitFailure(stderr: string): string {
  const first = stderr
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '');
  return first === undefined
    ? 'git failed'
    : `git failed: ${first.replace(/\/\/[^/@\s]+@/g, '//')}`;
}

/** Whether git ignores the path in the folder. A path of a folder that is not a repository is not ignored. */
export function isGitIgnoredIn(folder: string): (path: string) => boolean {
  return (path) => {
    try {
      execFileSync('git', ['check-ignore', '-q', '--', path], { cwd: folder, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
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
