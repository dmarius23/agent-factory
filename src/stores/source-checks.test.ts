import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inventProject, sampleProject } from '../core/index.js';
import type { Sources } from '../core/index.js';
import { createCodeSource } from './code-store.js';
import { createConfluenceSource } from './confluence-store.js';
import { createJiraSource } from './jira-store.js';
import { replayFetch } from './recording.js';
import type { Recording } from './recording.js';
import { checkSourceFacts } from './source-checks.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

const githubRecording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-pulls.json', import.meta.url), 'utf8'),
) as Recording;

const confluenceRecording = JSON.parse(
  readFileSync(new URL('./recordings/confluence-agentfacto-specs.json', import.meta.url), 'utf8'),
) as Recording;

/** Every source of facts, by name: it gives the facts it reads for a Project configuration. */
const SOURCES: [string, () => Promise<Partial<Omit<Sources, 'unreadable'>>>][] = [
  [
    'the Jira store',
    async () => {
      const reading = await createJiraSource({
        fetch: replayFetch(recording),
        environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
        pageSize: 5,
      })({ tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'AF' } });
      if (!('facts' in reading)) throw new Error('unavailable');
      // The Epics without a Feature line are handed on on purpose, for `core` to report: the
      // shared checks are about the facts of Features that can be read.
      const { tracker } = reading.facts;
      return tracker === undefined
        ? reading.facts
        : {
            ...reading.facts,
            tracker: {
              ...tracker,
              features: tracker.features.filter(({ record }) => record.startsWith('Feature:')),
            },
          };
    },
  ],
  [
    'the Confluence store',
    async () => {
      const reading = await createConfluenceSource({
        fetch: replayFetch(confluenceRecording),
        environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
        pageSize: 2,
      })({
        specStore: {
          kind: 'confluence',
          site: 'example.atlassian.net',
          space: 'AgentFacto',
          parentPage: '692322305',
          requirementsPage: '692355073',
        },
      });
      if (!('facts' in reading)) throw new Error('unavailable');
      return reading.facts;
    },
  ],
  [
    'the code store',
    async () => {
      const reading = await createCodeSource({
        fetch: replayFetch(githubRecording),
        environment: { GH_TOKEN: 'tok-1' },
        // The answers of git for a small repository: its history is built in the tests of the store.
        git: async ([verb, ...rest]) => {
          if (verb === 'for-each-ref') return 'refs/remotes/origin/dan/payments.T2-refund\n';
          if (verb !== 'log') return '';
          const sha = rest.includes('--not') ? 'b'.repeat(40) : 'a'.repeat(40);
          const message = rest.includes('--not')
            ? 'WIP refunds for payments.T2'
            : 'payments.T1 Add the payment form';
          return `${sha}\u001f${message}\n\u001e`;
        },
        loginToken: async () => undefined,
        pageSize: 2,
      })({ code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' } });
      if (!('facts' in reading)) throw new Error('unavailable');
      return reading.facts;
    },
  ],
  ['the sample project of core', async () => sampleProject().sources],
  [
    'an invented project of core with an inventory of legacy entry points',
    async () =>
      inventProject()
        .feature('payments', {
          spec: 'approved',
          source: 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)',
        })
        .feature('returns', { spec: 'written' })
        .inventory({ name: 'GET /invoices', feature: 'payments' })
        .build().sources,
  ],
  [
    'an invented project of core',
    async () =>
      inventProject()
        .feature('payments', {
          spec: 'approved-again',
          breakdown: 'approved',
          tickets: [{ blockedBy: [] }, { status: 'Done' }],
          questions: [{ open: false }],
        })
        .feature('returns', { dependsOn: ['payments@shipped'], dropped: true })
        .build().sources,
  ],
  [
    'an invented project of core with commits that touch paths',
    async () =>
      inventProject()
        .feature('payments', { spec: 'approved', area: 'src/payments/**' })
        .commit({ message: 'Fix rounding', paths: ['src/payments/fees.ts'] })
        .build().sources,
  ],
];

describe.each(SOURCES)('every source passes the shared checks: %s', (_name, read) => {
  it('supplies facts in the common form', async () => {
    expect(checkSourceFacts(await read())).toEqual([]);
  });
});

describe('the shared checks', () => {
  it.each([
    [
      'a Feature record without a Feature line',
      {
        features: [{ record: 'payments', title: 'P', dropped: false, link: 'https://x.example/1' }],
        tickets: [],
        questions: [],
      },
      'A Feature record has no valid "Feature:" line: "payments".',
    ],
    [
      'a Ticket of no Feature that was given',
      {
        features: [],
        tickets: [
          {
            text: 'payments.T1',
            title: 'T',
            status: 'Draft',
            blockedBy: [],
            link: 'https://x.example/2',
          },
        ],
        questions: [],
      },
      'The Ticket "payments.T1" belongs to no Feature that was given.',
    ],
    [
      'a Ticket without a link',
      {
        features: [
          { record: 'Feature: payments', title: 'P', dropped: false, link: 'https://x.example/1' },
        ],
        tickets: [
          { text: 'payments.T1', title: 'T', status: 'Draft', blockedBy: [], link: 'AF-2' },
        ],
        questions: [],
      },
      'The Ticket "payments.T1" has no link that opens it: "AF-2".',
    ],
  ])('finds %s', (_name, tracker, problem) => {
    expect(checkSourceFacts({ tracker })).toEqual([problem]);
  });

  it.each([
    [
      'an inventory without a version',
      { text: '| Entry point |\n', version: '', link: 'https://x.example/3' },
      'The inventory has no version.',
    ],
    [
      'an inventory without a link',
      { text: '| Entry point |\n', version: '4', link: 'legacy/entry-points.md' },
      'The inventory has no link that opens it: "legacy/entry-points.md".',
    ],
  ])('finds %s', (_name, inventory, problem) => {
    expect(checkSourceFacts({ specStore: { specs: [], inventory } })).toEqual([problem]);
  });

  const spec = (text: string, origin?: 'extracted' | 'written' | 'both') => ({
    feature: 'payments',
    text,
    version: '2',
    editedAt: '2026-12-01T09:00:00Z',
    editedBy: { name: 'Ana Pop', account: 'anapop' },
    link: 'https://x.example/4',
    ...(origin === undefined ? {} : { origin: origin as 'extracted' }),
  });

  it.each([
    [
      'says it was extracted, and its Source line says Written',
      spec('Source: Written.\n', 'extracted'),
    ],
    [
      'says it was written, and its Source line says Extracted',
      spec('Source: Extracted from a@1 (src)\n', 'written'),
    ],
    ['gives an origin that is neither extracted nor written', spec('Source: Written.\n', 'both')],
  ])('finds a Spec that %s', (_what, wrong) => {
    expect(checkSourceFacts({ specStore: { specs: [wrong] } })).toHaveLength(1);
  });

  it.each([
    [
      'a Spec that says it was written, as its Source line does',
      spec('Source: Written.\n', 'written'),
    ],
    [
      'a Spec that says it was extracted, as its Source line does',
      spec('Source: Extracted from a@1 (src)\n', 'extracted'),
    ],
    ['a Spec without a Source line that gives no origin', spec('# Payments\n')],
  ])('accepts %s', (_what, right) => {
    expect(checkSourceFacts({ specStore: { specs: [right] } })).toEqual([]);
  });
});

describe('the shared checks of the commits of the code', () => {
  const commit = (fields: Record<string, unknown>) => ({
    message: 'Fix rounding',
    onDefaultBranch: true,
    link: 'https://x.example/commit/2f00d00',
    ...fields,
  });
  const code = (fields: Record<string, unknown>) => ({
    unmergedBranches: [],
    openPullRequests: [],
    commits: [commit(fields) as never],
  });

  it.each([
    [
      'a path that is not relative to the root of the repository',
      { paths: ['/src/payments/fees.ts'] },
      'The commit "Fix rounding" touches "/src/payments/fees.ts", a path that is not relative to the root of the repository.',
    ],
    [
      'a date that is not ISO 8601 in UTC',
      { date: '10 Dec 2026' },
      'The commit "Fix rounding" has a time that is not ISO 8601 in UTC: "10 Dec 2026".',
    ],
    ['an empty ID', { id: '' }, 'The commit "Fix rounding" has an ID that is empty.'],
    [
      'a pull request without a title',
      { pullRequest: { title: '', branch: 'dan/fix' } },
      'The commit "Fix rounding" has a pull request without a title.',
    ],
    [
      'a pull request without a branch name',
      { pullRequest: { title: 'Fix', branch: '' } },
      'The commit "Fix rounding" has a pull request without a branch name.',
    ],
    [
      'a merge flag that is not true or false',
      { merge: 'yes' },
      'The commit "Fix rounding" says "yes" for whether it is a merge, and it is true or left out.',
    ],
  ])('finds a commit with %s', (_name, fields, problem) => {
    expect(checkSourceFacts({ code: code(fields) })).toEqual([problem]);
  });

  it('accepts a commit with an ID, an author, a date and relative paths', () => {
    const fields = {
      id: '2f00d00',
      author: { name: 'Ion Radu', account: 'ionradu' },
      date: '2026-12-10T08:00:00Z',
      paths: ['src/payments/fees.ts'],
    };

    expect(checkSourceFacts({ code: code(fields) })).toEqual([]);
  });
});

describe('the shared checks of the drift facts of the code', () => {
  const code = (fields: Record<string, unknown>) => ({
    unmergedBranches: [],
    openPullRequests: [],
    commits: [],
    ...fields,
  });

  it.each([
    [
      'a file that is not relative to the root of the repository',
      { files: ['src/a.ts', '/etc/passwd'] },
      'The file "/etc/passwd" on the default branch is not a path relative to the root of the repository.',
    ],
    ['a baseline that is empty', { driftSince: '' }, 'The baseline of drift is empty.'],
    [
      'an accepted-commits file without a link that opens it',
      { acceptedCommits: { text: '', link: 'docs/agents/accepted-commits.md' } },
      'The accepted-commits file has no link that opens it: "docs/agents/accepted-commits.md".',
    ],
  ])('finds %s', (_name, fields, problem) => {
    expect(checkSourceFacts({ code: code(fields) })).toEqual([problem]);
  });

  it('accepts files, a baseline, an accepted-commits file and a merge with a pull request', () => {
    const facts = code({
      files: ['README.md', 'src/payments/fees.ts'],
      driftSince: '2f00d00',
      acceptedCommits: { text: '', link: 'https://x.example/blob/main/accepted.md' },
      commits: [
        {
          id: '3a1',
          message: 'Merge',
          merge: true,
          pullRequest: { title: 'payments.T1 Fees', branch: 'ana/fees' },
          onDefaultBranch: true,
          link: 'https://x.example/commit/3a1',
        },
      ],
    });
    expect(checkSourceFacts({ code: facts })).toEqual([]);
  });

  it('is passed by the facts that an invented project of core supplies', () => {
    const { code: facts } = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**' })
      .commit({
        message: 'Fix rounding',
        paths: ['src/payments/fees.ts'],
        pullRequest: { title: 'payments.T1 Fees', branch: 'ana/fees' },
      })
      .driftSince('2f00d00')
      .files('src/payments/fees.ts')
      .acceptedCommits('2f00d00 none: tidy')
      .build().sources;
    expect(checkSourceFacts({ code: facts })).toEqual([]);
  });
});

describe('the in-memory sources of core', () => {
  it('supply the version of the inventory and whether each Spec was extracted or written', () => {
    const { specStore } = inventProject()
      .feature('payments', {
        spec: 'approved',
        source: 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)',
      })
      .feature('returns', { spec: 'written' })
      .inventory({ name: 'GET /invoices', feature: 'payments' })
      .build().sources;

    expect(specStore.inventory?.version).toBe('1');
    expect(specStore.specs.map(({ feature, origin }) => [feature, origin])).toEqual([
      ['payments', 'extracted'],
      ['returns', 'written'],
    ]);
  });
});
