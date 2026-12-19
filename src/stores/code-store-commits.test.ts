import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitIn } from '../cli/local-machine.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { CodeFacts } from '../core/index.js';
import { commitCacheOf, createStoreCache } from './cache.js';
import { createCodeSource } from './code-store.js';
import type { CodeStoreOptions } from './code-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';
import { checkSourceFacts } from './source-checks.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-commit-pulls.json', import.meta.url), 'utf8'),
) as Recording;

/** The IDs of the commits that `build` makes: the dates and the contents are fixed, so the IDs are too. */
const ID = {
  setUp: '9dcd908533f754369387ad8eda84729558ee4915',
  form: 'e1a66d187f735c3ef588641180a6e1609125bd89',
  roundRefunds: '8937ae914b3d6e53b3036e977d884ae263eee79a',
  merge: 'd412605854d6783c204a30d218b962f1302a6418',
  docs: '489d343282d27a198cf05864d00a01b00d5f1152',
  accept: '32064fab4497425852cf5bdf9556c236a2017b4b',
  cap: '44a145be0b9d22cf194e1b7a678afbccaefb637b',
};

const drift = {
  since: ID.setUp.slice(0, 7),
  exemptTypes: ['chore', 'ci', 'build', 'style'],
  ignoredPaths: ['docs/**'],
  acceptedCommitsFile: 'docs/agents/accepted-commits.md',
};

const configuration: ProjectConfiguration = {
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
  drift,
};

/** A small repository: a remote with `main`, and the clone of Ana, which has fetched it. */
function build(): { me: string; addTheCap: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'code-commits-'));
  const remote = join(root, 'remote.git');
  const colleague = join(root, 'colleague');
  const me = join(root, 'ana');
  let day = 1;
  const git = (folder: string, ...args: string[]): string =>
    execFileSync('git', args, {
      cwd: folder,
      env: {
        ...process.env,
        // Signed commits would give other IDs on a machine that signs, so the test never signs.
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'commit.gpgsign',
        GIT_CONFIG_VALUE_0: 'false',
        GIT_AUTHOR_NAME: 'Ana Pop',
        GIT_AUTHOR_EMAIL: 'ana@example.com',
        GIT_COMMITTER_NAME: 'Ana Pop',
        GIT_COMMITTER_EMAIL: 'ana@example.com',
        GIT_AUTHOR_DATE: `2026-12-0${day}T09:00:00Z`,
        GIT_COMMITTER_DATE: `2026-12-0${day}T09:00:00Z`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
      .toString()
      .trim();
  const commit = (message: string, files: Record<string, string>): void => {
    day += 1;
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(colleague, file)), { recursive: true });
      writeFileSync(join(colleague, file), text);
    }
    git(colleague, 'add', '-A');
    git(colleague, 'commit', '-m', message);
  };
  git(root, 'init', '--bare', '--initial-branch=main', remote);
  git(root, 'clone', remote, colleague);
  git(colleague, 'checkout', '-b', 'main');
  commit('chore: set up the shop', {
    'README.md': 'Shop\n',
    'src/payments/pay.ts': 'export {};\n',
  });
  commit('feat: add the payment form', { 'src/payments/form.ts': 'export const form = 1;\n' });
  git(colleague, 'checkout', '-b', 'dan/refund-fix');
  commit('fix: round refunds', { 'src/payments/refund.ts': 'export const r = 1;\n' });
  git(colleague, 'checkout', 'main');
  day += 1;
  git(
    colleague,
    'merge',
    '--no-ff',
    '-m',
    'Merge pull request #9 from dan/refund-fix',
    'dan/refund-fix',
  );
  commit('docs: describe refunds', { 'docs/refunds.md': 'Refunds\n' });
  commit('chore: accept the payment form', {
    'docs/agents/accepted-commits.md': `${ID.form} payments.T1\n`,
  });
  git(colleague, 'push', 'origin', 'main');
  git(root, 'clone', remote, me);
  return {
    me,
    addTheCap: () => {
      commit('fix: cap the refund', { 'src/payments/refund.ts': 'export const r = 2;\n' });
      git(colleague, 'push', 'origin', 'main');
    },
  };
}

const { me } = build();

function source(folder: string, overrides: Partial<CodeStoreOptions> = {}) {
  const pullRequests: string[] = [];
  const commands: string[][] = [];
  const replay = replayFetch(recording);
  const fetch: HttpFetch = async (url, init) => {
    if (url.includes('/commits/')) pullRequests.push(url);
    return replay(url, init);
  };
  const run = gitIn(folder);
  return {
    pullRequests,
    commands,
    read: createCodeSource({
      fetch,
      environment: { GH_TOKEN: 'tok' },
      git: async (args) => {
        commands.push(args);
        return run(args);
      },
      loginToken: async () => undefined,
      now: () => 1_000_000,
      ...overrides,
    }),
  };
}

async function codeOf(
  folder = me,
  overrides: Partial<CodeStoreOptions> = {},
  project: ProjectConfiguration = configuration,
): Promise<CodeFacts> {
  const reading = await source(folder, overrides).read(project);
  if (!('facts' in reading) || reading.facts.code === undefined) {
    throw new Error(`The code store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.code;
}

const link = (id: string) => `https://github.com/acme/shop/commit/${id}`;
const ana = { name: 'Ana Pop', account: 'ana@example.com' };

describe('the commits of the default branch after the baseline', () => {
  it('are the commits after the baseline, the newest first, and then the baseline itself, with no paths', async () => {
    const { commits } = await codeOf();
    expect(commits.map(({ id }) => id)).toEqual([
      ID.accept,
      ID.docs,
      ID.merge,
      ID.roundRefunds,
      ID.form,
      ID.setUp,
    ]);
    expect(commits.at(-1)).toEqual({
      id: ID.setUp,
      message: 'chore: set up the shop',
      onDefaultBranch: true,
      link: link(ID.setUp),
    });
  });

  it('carry the ID, message, author, date, link and the paths they touch', async () => {
    const { commits } = await codeOf();
    expect(commits.find(({ id }) => id === ID.form)).toEqual({
      id: ID.form,
      message: 'feat: add the payment form',
      author: ana,
      date: '2026-12-03T09:00:00Z',
      paths: ['src/payments/form.ts'],
      pullRequest: { title: 'payments.T1 Add the payment form', branch: 'ana/payments.T1-form' },
      onDefaultBranch: true,
      link: link(ID.form),
    });
  });

  it('say that a merge commit is a merge, and give the paths it brings in', async () => {
    const { commits } = await codeOf();
    const merge = commits.find(({ id }) => id === ID.merge);
    expect(merge?.merge).toBe(true);
    expect(merge?.paths).toEqual(['src/payments/refund.ts']);
    expect(commits.filter(({ merge: is }) => is === true)).toHaveLength(1);
  });

  it('carry the title and the branch of the pull request that produced them, from GitHub', async () => {
    const { commits } = await codeOf();
    expect(commits.map(({ id, pullRequest }) => [id?.slice(0, 7), pullRequest])).toEqual([
      [ID.accept.slice(0, 7), undefined],
      [ID.docs.slice(0, 7), undefined],
      [ID.merge.slice(0, 7), { title: 'Round the refunds', branch: 'dan/refund-fix' }],
      [ID.roundRefunds.slice(0, 7), { title: 'Round the refunds', branch: 'dan/refund-fix' }],
      [
        ID.form.slice(0, 7),
        { title: 'payments.T1 Add the payment form', branch: 'ana/payments.T1-form' },
      ],
      [ID.setUp.slice(0, 7), undefined],
    ]);
  });

  it('give no commit of the default branch when the baseline is not in the clone', async () => {
    const { commits } = await codeOf(
      me,
      {},
      {
        ...configuration,
        drift: { ...drift, since: 'abcdef1' },
      },
    );
    expect(commits).toEqual([]);
  });

  it('give the baseline as the Project configuration names it', async () => {
    expect((await codeOf()).driftSince).toBe(ID.setUp.slice(0, 7));
  });

  it('are not read when GitHub refuses the pull requests of a commit', async () => {
    const reading = await source(me, {
      fetch: async () => ({ status: 403, json: async () => ({}) }),
    }).read(configuration);
    expect(reading).toHaveProperty('unavailable');
  });
});

describe('the files on the default branch', () => {
  it('are listed from the copy of the remote branch, relative to the root', async () => {
    expect((await codeOf()).files).toEqual([
      'README.md',
      'docs/agents/accepted-commits.md',
      'docs/refunds.md',
      'src/payments/form.ts',
      'src/payments/pay.ts',
      'src/payments/refund.ts',
    ]);
  });
});

describe('the accepted-commits file', () => {
  it('is read from the default branch, whatever the working tree says', async () => {
    const checkout = build().me;
    mkdirSync(join(checkout, 'docs/agents'), { recursive: true });
    writeFileSync(join(checkout, 'docs/agents/accepted-commits.md'), 'not reviewed yet\n');
    expect((await codeOf(checkout)).acceptedCommits).toEqual({
      text: `${ID.form} payments.T1\n`,
      link: 'https://github.com/acme/shop/blob/main/docs/agents/accepted-commits.md',
    });
  });

  it('is read from the path that the drift file names', async () => {
    const reading = await codeOf(
      me,
      {},
      {
        ...configuration,
        drift: { ...drift, acceptedCommitsFile: 'docs/refunds.md' },
      },
    );
    expect(reading.acceptedCommits?.text).toBe('Refunds\n');
  });

  it('is left out when the default branch has no such file', async () => {
    const reading = await codeOf(
      me,
      {},
      {
        ...configuration,
        drift: { ...drift, acceptedCommitsFile: 'docs/none.md' },
      },
    );
    expect(reading).not.toHaveProperty('acceptedCommits');
  });
});

describe('a Project without the drift file', () => {
  it('gets none of the drift facts and no extra request', async () => {
    const { read, pullRequests } = source(me, { fetch: replayFetchOfNoCommits() });
    const reading = await read({ code: configuration.code } as ProjectConfiguration);
    const code = 'facts' in reading ? reading.facts.code : undefined;
    expect(code).toBeDefined();
    expect(code).not.toHaveProperty('files');
    expect(code).not.toHaveProperty('driftSince');
    expect(code).not.toHaveProperty('acceptedCommits');
    expect(pullRequests).toEqual([]);
  });
});

function replayFetchOfNoCommits(): HttpFetch {
  return async (url) => {
    if (url.includes('/commits/')) throw new Error(`Unexpected request ${url}`);
    return { status: 200, json: async () => [] };
  };
}

describe('the cache of commits', () => {
  const memory = () => {
    let text: string | undefined;
    return { read: () => text, write: (written: string) => void (text = written) };
  };
  const touched = (commands: string[][]) =>
    commands.filter(([verb]) => verb === 'diff-tree').length;

  it('keeps each commit, so that a refresh reads only the commits that are new', async () => {
    const project = build();
    const cache = commitCacheOf(createStoreCache(memory(), '1'));
    const first = source(project.me, { commitCache: cache });
    await first.read(configuration);
    project.addTheCap();
    const refresh = source(project.me, { commitCache: cache });
    const reading = await refresh.read(configuration);
    expect(touched(first.commands)).toBe(5);
    expect(first.pullRequests).toHaveLength(5);
    expect(touched(refresh.commands)).toBe(1);
    expect(refresh.pullRequests).toEqual([
      `https://api.github.com/repos/acme/shop/commits/${ID.cap}/pulls?per_page=100`,
    ]);
    const code = 'facts' in reading ? reading.facts.code : undefined;
    expect(code?.commits.map(({ id }) => id)).toEqual([
      ID.cap,
      ID.accept,
      ID.docs,
      ID.merge,
      ID.roundRefunds,
      ID.form,
      ID.setUp,
    ]);
  });

  it('changes no result when it is deleted', async () => {
    const cache = commitCacheOf(createStoreCache(memory(), '1'));
    const withCache = await codeOf(me, { commitCache: cache });
    const warm = await codeOf(me, { commitCache: cache });
    const deleted = await codeOf(me, {
      commitCache: commitCacheOf(createStoreCache(memory(), '1')),
    });
    const without = await codeOf(me);
    expect(warm).toEqual(withCache);
    expect(deleted).toEqual(withCache);
    expect(without).toEqual(withCache);
  });

  it('is ignored when its file cannot be read', async () => {
    const broken = commitCacheOf(
      createStoreCache({ read: () => '{not json', write: () => undefined }, '1'),
    );
    expect(await codeOf(me, { commitCache: broken })).toEqual(await codeOf(me));
  });
});

describe('the checkout of the person', () => {
  it('is only read by the drift facts', async () => {
    const { read, commands } = source(me);
    await read(configuration);
    expect(new Set(commands.map(([verb]) => verb))).toEqual(
      new Set([
        'fetch',
        'rev-parse',
        'merge-base',
        'log',
        'for-each-ref',
        'diff-tree',
        'ls-tree',
        'show',
      ]),
    );
  });
});

describe('the facts of the commits', () => {
  it('pass the shared checks', async () => {
    expect(checkSourceFacts({ code: await codeOf() })).toEqual([]);
  });
});
