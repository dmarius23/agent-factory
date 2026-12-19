import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  registerConfluenceSource,
  registerGitHubIssuesSource,
  registerJiraSource,
  registerLocalMarkdownSource,
  registerRepositorySpecSource,
  replayFetch,
} from '../stores/index.js';
import type { Recording } from '../stores/index.js';
import { gitIn } from './local-machine.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

/**
 * The same sample shop, held once in each of the three Trackers (Jira, GitHub Issues, local
 * markdown) and once in each of the two Spec stores (Confluence, repository files), as hand-written
 * recordings. Every combination must give every Feature the same Feature status.
 */
const read = (name: string): Recording =>
  JSON.parse(
    readFileSync(new URL(`../stores/recordings/${name}.json`, import.meta.url), 'utf8'),
  ) as Recording;

const TRACKERS = {
  jira: [
    'tracker:',
    '  kind: jira',
    '  site: example.atlassian.net',
    '  project: SHOP',
    '  epic-statuses:',
    '    spec-awaiting-approval: Spec awaiting approval',
    '    spec-approved: Breakdown awaiting approval',
    '    breakdown-approved: Ready',
    '    dropped: Dropped',
  ],
  'github-issues': ['tracker:', '  kind: github-issues', '  repository: acme/shop'],
  'local-markdown': ['tracker:', '  kind: local-markdown', '  folder: .scratch'],
} as const;
const SPEC_STORES = {
  confluence: [
    'spec-store:',
    '  kind: confluence',
    '  site: example.atlassian.net',
    '  space: SHOP',
    '  parent-page: 1001',
  ],
  'repository-files': ['spec-store:', '  kind: repository-files', '  folder: docs/specs'],
} as const;
const STATUS_NAMES = {
  jira: {
    'needs-triage': 'Needs triage',
    'needs-info': 'Needs info',
    'ready-for-agent': 'Ready for agent',
    'ready-for-human': 'Ready for human',
    wontfix: "Won't do",
    'in-build': 'In build',
    'in-review': 'In review',
    done: 'Done',
  },
  other: {
    'needs-triage': 'needs-triage',
    'needs-info': 'needs-info',
    'ready-for-agent': 'ready-for-agent',
    'ready-for-human': 'ready-for-human',
    wontfix: 'wontfix',
    'in-build': 'in-build',
    'in-review': 'in-review',
    done: 'done',
  },
};

const fromRepository = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

function projectFiles(tracker: keyof typeof TRACKERS, specStore: keyof typeof SPEC_STORES) {
  const names = tracker === 'jira' ? STATUS_NAMES.jira : STATUS_NAMES.other;
  return (path: string): string | undefined => {
    if (path === 'docs/agents/issue-tracker.md') {
      return [
        '---',
        ...TRACKERS[tracker],
        ...SPEC_STORES[specStore],
        'code:',
        '  git-host: github',
        '  repository: acme/shop',
        '  default-branch: main',
        '---',
      ].join('\n');
    }
    if (path === 'docs/agents/triage-labels.md') {
      return [
        '---',
        'ticket-statuses:',
        ...Object.entries(names).map(([role, name]) => `  ${role}: ${name}`),
        'question-statuses:',
        '  open: Open',
        '  answered: Answered',
        '  closed: Closed',
        '---',
      ].join('\n');
    }
    return fromRepository(path);
  };
}

const people = {
  ana: { name: 'Ana Pop', email: 'ana@example.com' },
};

function git(folder: string, when: string, ...args: string[]): string {
  const { name, email } = people.ana;
  return execFileSync('git', args, {
    cwd: folder,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: email,
      ...(when === 'now' ? {} : { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .toString()
    .trim();
}

let clone: string;
const hashes: Record<string, string> = {};
let exchanges: Recording['exchanges'] = [];
const anyRecording = read('shop-sample-jira');

/** A small repository whose `main` holds the Spec of each Feature that has one, one commit each. */
beforeAll(() => {
  const root = mkdtempSync(join(tmpdir(), 'six-combinations-'));
  const remote = join(root, 'remote.git');
  const work = join(root, 'work');
  clone = join(root, 'ana');
  const at = '2026-12-01T09:00:00+00:00';
  git(root, at, 'init', '--bare', '--initial-branch=main', remote);
  git(root, at, 'clone', remote, work);
  git(work, at, 'checkout', '-b', 'main');
  mkdirSync(join(work, 'docs', 'specs'), { recursive: true });
  for (const feature of ['payments', 'basket', 'search', 'checkout', 'reviews', 'wishlist']) {
    writeFileSync(
      join(work, 'docs', 'specs', `${feature}.md`),
      `Feature: ${feature}\n\nS1: As a customer, I want ${feature} to work, so that I can shop.\n`,
    );
    git(work, at, 'add', '.');
    git(work, at, 'commit', '-m', `Spec of ${feature}`);
    hashes[`version:${feature}`] = git(work, 'now', 'rev-parse', 'HEAD');
  }
  git(work, 'now', 'push', 'origin', 'main');
  git(root, 'now', 'clone', remote, clone);

  const files = readFileSync(
    new URL('../stores/recordings/shop-sample-github-files.json', import.meta.url),
    'utf8',
  );
  let text = files;
  for (const [key, hash] of Object.entries(hashes)) text = text.replaceAll(`{{${key}}}`, hash);
  exchanges = [
    ...read('shop-sample-jira').exchanges,
    ...read('shop-sample-confluence').exchanges,
    ...read('shop-sample-github-issues').exchanges,
    ...(JSON.parse(text) as Recording).exchanges,
  ];
});

const environment = {
  ATLASSIAN_EMAIL: 'ana@example.com',
  ATLASSIAN_API_TOKEN: 'tok-1',
  GH_TOKEN: 'ghp-1',
};

async function featureStatuses(
  tracker: keyof typeof TRACKERS,
  specStore: keyof typeof SPEC_STORES,
) {
  const fetch = replayFetch({ ...anyRecording, exchanges });
  const github = { fetch, environment, loginToken: async () => undefined };
  const sources = createSourceRegistry();
  registerJiraSource(sources, { fetch, environment });
  registerGitHubIssuesSource(sources, github);
  registerLocalMarkdownSource(sources, github);
  registerConfluenceSource(sources, { fetch, environment });
  registerRepositorySpecSource(sources, { ...github, git: gitIn(clone) });
  // The code is the work of the sample shop: the card payment is merged.
  sources.register('code', 'github', () => ({
    facts: {
      code: {
        unmergedBranches: [],
        openPullRequests: [],
        commits: [
          {
            message: 'payments.T1 Take a card payment',
            onDefaultBranch: true,
            link: 'https://github.com/acme/shop/commit/1a2b3c4',
          },
        ],
      },
    },
  }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status', '--json'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile: projectFiles(tracker, specStore), sources },
  );
  const snapshot = JSON.parse(printed[0] ?? '{}') as {
    features: { name: string; status: string }[];
    droppedFeatures: { name: string }[];
  };
  return { exitCode, errors, snapshot };
}

const COMBINATIONS = (Object.keys(TRACKERS) as (keyof typeof TRACKERS)[]).flatMap((tracker) =>
  (Object.keys(SPEC_STORES) as (keyof typeof SPEC_STORES)[]).map((specStore) => ({
    tracker,
    specStore,
  })),
);

describe('the same sample shop in every Tracker and every Spec store', () => {
  it('covers the six combinations of three Trackers and two Spec stores', () => {
    expect(COMBINATIONS).toHaveLength(6);
  });

  it.each(COMBINATIONS)(
    'gives every Feature the same Feature status with the Tracker $tracker and the Specs in $specStore',
    async ({ tracker, specStore }) => {
      const { exitCode, errors, snapshot } = await featureStatuses(tracker, specStore);

      expect(errors).toEqual([]);
      expect(exitCode).toBe(0);
      expect(snapshot.features.map(({ name, status }) => `${name}: ${status}`).sort()).toEqual([
        'basket: ready',
        'checkout: spec-awaiting-approval',
        'payments: shipped',
        'reviews: needs-info',
        'search: breakdown-awaiting-approval',
        'wishlist: spec-in-progress',
      ]);
      expect(snapshot.droppedFeatures.map(({ name }) => name)).toEqual(['loyalty']);
    },
  );
});
