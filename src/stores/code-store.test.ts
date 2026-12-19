import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { gitIn } from '../cli/local-machine.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { CodeFacts } from '../core/index.js';
import { createCodeSource, registerCodeSource } from './code-store.js';
import type { CodeStoreOptions } from './code-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';
import { checkSourceFacts } from './source-checks.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-pulls.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
};

const identity = {
  GIT_AUTHOR_NAME: 'Ana Pop',
  GIT_AUTHOR_EMAIL: 'ana@example.com',
  GIT_COMMITTER_NAME: 'Ana Pop',
  GIT_COMMITTER_EMAIL: 'ana@example.com',
};

function git(folder: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: folder,
    env: { ...process.env, ...identity },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .toString()
    .trim();
}

/** Adds a commit with that message that changes one file. */
function commit(folder: string, message: string, file = 'notes.txt'): void {
  writeFileSync(join(folder, file), `${message}\n${Math.random()}`);
  git(folder, 'add', file);
  git(folder, 'commit', '-m', message);
}

let me: string;
let before: { head: string; main: string; status: string; branch: string; file: string };

/**
 * A small project: a remote with `main` and the branches of colleagues, and the clone of Ana,
 * who works on her own branch with a change she did not commit and whose copy of `main` is
 * out of date.
 */
beforeAll(() => {
  const root = mkdtempSync(join(tmpdir(), 'code-store-'));
  const remote = join(root, 'remote.git');
  const colleague = join(root, 'colleague');
  me = join(root, 'ana');
  git(root, 'init', '--bare', '--initial-branch=main', remote);
  git(root, 'clone', remote, colleague);
  git(colleague, 'checkout', '-b', 'main');
  commit(colleague, 'Set up the shop');
  commit(colleague, 'payments.T1 Add the payment form');
  git(colleague, 'push', 'origin', 'main');
  git(colleague, 'branch', 'merged/payments.T1-form');
  git(colleague, 'push', 'origin', 'merged/payments.T1-form');
  git(colleague, 'checkout', '-b', 'dan/payments.T2-refund');
  commit(colleague, 'WIP refunds for payments.T2');
  git(colleague, 'push', 'origin', 'dan/payments.T2-refund');
  git(colleague, 'checkout', '-b', 'dan/cleanup', 'main');
  commit(colleague, 'Tidy the folders');
  git(colleague, 'push', 'origin', 'dan/cleanup');
  git(colleague, 'checkout', 'main');

  git(root, 'clone', remote, me);
  git(me, 'checkout', '-b', 'ana/own-work');
  writeFileSync(join(me, 'notes.txt'), 'a change that is not committed yet');
  mkdirSync(join(me, 'draft'));
  writeFileSync(join(me, 'draft', 'idea.txt'), 'not added to git');

  // After Ana's last fetch the colleague merges one more Ticket into main.
  commit(colleague, 'payments.T3 Send the receipt by email');
  git(colleague, 'push', 'origin', 'main');

  before = snapshot();
});

function snapshot() {
  return {
    head: git(me, 'rev-parse', 'HEAD'),
    main: git(me, 'rev-parse', 'refs/heads/main'),
    status: git(me, 'status', '--porcelain', '--untracked-files=all'),
    branch: git(me, 'symbolic-ref', 'HEAD'),
    file: readFileSync(join(me, 'notes.txt'), 'utf8'),
  };
}

const environment = { GH_TOKEN: 'tok-from-environment' };

function source(overrides: Partial<CodeStoreOptions> = {}) {
  const requests: { url: string; headers?: Record<string, string> }[] = [];
  const replay = replayFetch(recording);
  const fetch: HttpFetch = async (url, init) => {
    requests.push({ url, ...(init?.headers === undefined ? {} : { headers: init.headers }) });
    return replay(url, init);
  };
  return {
    requests,
    read: createCodeSource({
      fetch,
      environment,
      git: gitIn(me),
      loginToken: async () => undefined,
      pageSize: 2,
      ...overrides,
    }),
  };
}

async function codeOf(overrides?: Partial<CodeStoreOptions>): Promise<CodeFacts> {
  const reading = await source(overrides).read(configuration);
  if (!('facts' in reading) || reading.facts.code === undefined) {
    throw new Error(`The code store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.code;
}

describe('commits on the default branch', () => {
  it('are found from the copy of the remote branch, though the checkout is on another branch and out of date', async () => {
    const { commits } = await codeOf();
    expect(commits.filter(({ onDefaultBranch }) => onDefaultBranch).map((c) => c.message)).toEqual([
      'payments.T3 Send the receipt by email',
      'payments.T1 Add the payment form',
    ]);
  });

  it('carry the link that opens the commit on GitHub', async () => {
    const { commits } = await codeOf();
    const sha = git(me, 'rev-parse', 'refs/remotes/origin/main');
    expect(commits[0]?.link).toBe(`https://github.com/acme/shop/commit/${sha}`);
  });
});

describe('unmerged branches', () => {
  it("are found, including a colleague's, when they cite a Ticket", async () => {
    const { unmergedBranches } = await codeOf();
    expect(unmergedBranches).toEqual([
      {
        name: 'dan/payments.T2-refund',
        link: 'https://github.com/acme/shop/tree/dan/payments.T2-refund',
      },
    ]);
  });

  it('give the commits that are not on the default branch', async () => {
    const { commits } = await codeOf();
    expect(
      commits.filter(({ onDefaultBranch }) => !onDefaultBranch).map(({ message }) => message),
    ).toEqual(['WIP refunds for payments.T2']);
  });
});

describe('open pull requests', () => {
  it('that cite a Ticket are read with their reviewers and the people who reviewed', async () => {
    const { openPullRequests } = await codeOf();
    expect(openPullRequests).toEqual([
      {
        title: 'payments.T2 Add the refund endpoint',
        reviewers: [
          { name: 'bo-ionescu', account: 'bo-ionescu' },
          { name: 'dan-marin', account: 'dan-marin' },
        ],
        link: 'https://github.com/acme/shop/pull/12',
      },
      {
        title: 'returns.T1 Start the return form',
        reviewers: [],
        link: 'https://github.com/acme/shop/pull/14',
      },
    ]);
  });
});

describe('signing in to GitHub', () => {
  it.each([
    ['the token of the command-line login when there is one', 'tok-from-login', 'tok-from-login'],
    ['the token of the environment when there is no login', undefined, 'tok-from-environment'],
  ])('uses %s', async (_name, login, expected) => {
    const { read, requests } = source({ loginToken: async () => login });
    await read(configuration);
    expect(requests.at(-1)?.headers?.Authorization).toBe(`Bearer ${expected}`);
  });

  it('also reads GITHUB_TOKEN', async () => {
    const { read, requests } = source({ environment: { GITHUB_TOKEN: 'tok-github' } });
    await read(configuration);
    expect(requests[0]?.headers?.Authorization).toBe('Bearer tok-github');
  });

  it('says which credential is missing and how to fix it, when there is neither', async () => {
    const { read, requests } = source({ environment: {} });
    const reading = await read(configuration);
    expect(reading).toEqual({
      failure: 'no-credentials',
      unavailable:
        'No GitHub credential: you are not signed in with the GitHub command-line tool and GH_TOKEN is not set. Run "gh auth login", or set GH_TOKEN (or GITHUB_TOKEN) to a personal access token that can read the repository, outside the repository of the project.',
    });
    expect(requests).toEqual([]);
  });
});

describe('when GitHub refuses', () => {
  const refused = (status: number): Partial<CodeStoreOptions> => ({
    fetch: async () => ({ status, json: async () => ({}) }),
  });

  it.each([
    [401, 'GitHub rejected the token.'],
    [403, 'GitHub does not let this account read the pull requests of acme/shop.'],
    [404, 'GitHub has no repository acme/shop, or this account cannot see it.'],
    [429, 'GitHub limits the requests of this account at the moment.'],
  ])('says why after %i, without the token', async (status, start) => {
    const reading = await source(refused(status)).read(configuration);
    expect(reading).toHaveProperty('unavailable');
    const { unavailable } = reading as { unavailable: string };
    expect(unavailable.startsWith(start)).toBe(true);
    expect(unavailable).not.toContain('tok-from-environment');
  });

  it('says so when the default branch has no copy in the clone', async () => {
    const reading = await source().read({
      code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'trunk' },
    });
    expect(reading).toEqual({
      failure: 'not-found',
      unavailable:
        'The local clone has no copy of the branch "trunk" of the remote "origin". Check "default-branch" under "code" in docs/agents/issue-tracker.md, and that the remote "origin" is the repository acme/shop.',
    });
  });
});

describe('fetching', () => {
  it('happens when the tool starts and then at most once a minute', async () => {
    const commands: string[][] = [];
    let time = 1_000_000;
    const { read } = source({
      git: async (args) => {
        commands.push(args);
        return '';
      },
      now: () => time,
    });
    const fetches = () => commands.filter(([verb]) => verb === 'fetch').length;
    await read(configuration);
    expect(fetches()).toBe(1);
    time += 20_000;
    await read(configuration);
    time += 39_000;
    await read(configuration);
    expect(fetches()).toBe(1);
    time += 1_000;
    await read(configuration);
    expect(fetches()).toBe(2);
  });

  it('still reads what the clone has when the remote cannot be reached', async () => {
    const { commits } = await codeOf({
      git: async (args) => {
        if (args[0] === 'fetch') throw new Error('no network');
        return gitIn(me)(args);
      },
    });
    expect(commits.length).toBeGreaterThan(0);
  });
});

describe('the checkout of the person', () => {
  it('is never changed: working tree, current branch, local branches and files stay as they were', async () => {
    const commands: string[][] = [];
    await codeOf({
      git: async (args) => {
        commands.push(args);
        return gitIn(me)(args);
      },
    });
    expect(snapshot()).toEqual(before);
    expect(before.branch).toBe('refs/heads/ana/own-work');
    expect(before.status).toContain('draft/idea.txt');
    expect(commands.map(([verb]) => verb).sort()).toEqual(
      expect.arrayContaining(['fetch', 'log', 'for-each-ref']),
    );
    // Only commands that read the history, and the fetch of the copies of the remote branches.
    expect(new Set(commands.map(([verb]) => verb))).toEqual(
      new Set(['fetch', 'rev-parse', 'log', 'for-each-ref']),
    );
  });
});

describe('the code store as a source', () => {
  it('is registered for the git host github', () => {
    const registry = createSourceRegistry();
    registerCodeSource(registry, {
      fetch: replayFetch(recording),
      environment,
      git: gitIn(me),
      loginToken: async () => undefined,
    });
    expect(registry.findAsync('code', 'github')).toBeDefined();
  });

  it('refuses a Project configuration of another git host', async () => {
    const reading: StoreReading = await source().read({
      code: { gitHost: 'gitlab', repository: 'acme/shop', defaultBranch: 'main' },
    } as unknown as ProjectConfiguration);
    expect(reading).toHaveProperty('unavailable');
  });

  it('supplies facts in the common form', async () => {
    expect(checkSourceFacts({ code: await codeOf() })).toEqual([]);
  });
});
