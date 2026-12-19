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
});
