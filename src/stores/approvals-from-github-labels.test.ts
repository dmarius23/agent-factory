import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import { buildProjectSnapshot } from '../core/index.js';
import type { Sources } from '../core/index.js';
import { checkSourceFacts, createConfluenceSource, replayFetch } from './index.js';
import type { HttpFetch, Recording } from './index.js';

const read = (name: string): Recording =>
  JSON.parse(readFileSync(new URL(`./recordings/${name}`, import.meta.url), 'utf8')) as Recording;
const confluence = read('confluence-agentfacto-specs.json');
const issues = read('github-acme-shop-issues.json');
/** The answers of Confluence and of the issues of GitHub, in one recording. */
const recording: Recording = {
  ...confluence,
  exchanges: [...confluence.exchanges, ...issues.exchanges],
};

const configuration: ProjectConfiguration = {
  tracker: { kind: 'github-issues', repository: 'acme/shop' },
  specStore: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'AgentFacto',
    parentPage: '692322305',
    requirementsPage: '692355073',
  },
};
const environment = {
  ATLASSIAN_EMAIL: 'ana@example.com',
  ATLASSIAN_API_TOKEN: 'tok-1',
  GH_TOKEN: 'ghp-1',
};
const ION = { name: 'ion-radu', account: 'ion-radu' };
const issue = (n: number) => `https://github.com/acme/shop/issues/${n}`;

async function readRecorded(
  options: {
    fetch?: HttpFetch;
    environment?: Record<string, string>;
    loginToken?: string;
  } = {},
) {
  const source = createConfluenceSource({
    fetch: options.fetch ?? replayFetch(recording),
    environment: options.environment ?? environment,
    loginToken: async () => options.loginToken,
    pageSize: 2,
  });
  return source(configuration);
}

async function factsOf(options?: Parameters<typeof readRecorded>[0]) {
  const reading = await readRecorded(options);
  if (!('facts' in reading)) throw new Error(`No facts: ${JSON.stringify(reading)}`);
  return reading.facts;
}

async function approvalsOf(feature: string) {
  const { approvals } = await factsOf();
  return approvals?.features.find((entry) => entry.feature === feature);
}

describe('the approvals read from the labels on the issues of the Features', () => {
  it.each([
    { feature: 'conventions', at: '2026-12-05T07:15:00Z', link: issue(20) },
    { feature: 'core', at: '2026-12-05T10:00:00Z', link: issue(21) },
    { feature: 'stores', at: '2026-12-10T09:30:00Z', link: issue(22) },
  ])(
    'returns the moment the Spec of $feature was submitted: the last time spec-submitted was put on',
    async ({ feature, at, link }) => {
      expect((await approvalsOf(feature))?.specSubmitted).toEqual({ at, link });
    },
  );

  it.each([
    {
      feature: 'conventions',
      approvals: [{ by: ION, at: '2026-12-06T13:00:00Z', version: '7', link: issue(20) }],
    },
    {
      feature: 'core',
      approvals: [{ by: ION, at: '2026-12-06T13:05:00Z', version: '1', link: issue(21) }],
    },
    {
      feature: 'stores',
      approvals: [{ by: ION, at: '2026-12-10T22:04:00Z', version: '4', link: issue(22) }],
    },
  ])(
    'returns the Spec approval of $feature with who put spec-approved on, when, and the page version that was current then',
    async ({ feature, approvals }) => {
      expect((await approvalsOf(feature))?.specApprovals).toEqual(approvals);
    },
  );

  it.each([
    {
      feature: 'conventions',
      approvals: [{ by: ION, at: '2026-12-08T10:20:30Z', link: issue(20) }],
    },
    { feature: 'core', approvals: [] },
    { feature: 'stores', approvals: [] },
  ])(
    'returns the breakdown approval of $feature with who put breakdown-approved on and when, and none when it was taken off again',
    async ({ feature, approvals }) => {
      expect((await approvalsOf(feature))?.breakdownApprovals).toEqual(approvals);
    },
  );

  it('returns nothing for a Feature whose submission was taken off again, and for an issue that is no Feature', async () => {
    const { approvals } = await factsOf();

    expect(approvals?.features.map(({ feature }) => feature)).toEqual([
      'conventions',
      'core',
      'stores',
    ]);
  });

  it('is in the form that core asks for', async () => {
    expect(checkSourceFacts(await factsOf())).toEqual([]);
  });

  it('lets an edit after the approval be detected, as for any other Tracker', async () => {
    const facts = await factsOf();
    const sources: Sources = {
      tracker: {
        features: ['conventions', 'core', 'stores'].map((name) => ({
          record: `Feature: ${name}`,
          title: name,
          dropped: false,
          link: `https://github.com/acme/shop/issues/${name}`,
        })),
        tickets: [],
        questions: [],
      },
      specStore: facts.specStore ?? { specs: [] },
      approvals: facts.approvals ?? { features: [] },
      code: { unmergedBranches: [], commits: [], openPullRequests: [] },
    };

    const snapshot = buildProjectSnapshot({
      configuration,
      sources,
      now: new Date('2026-12-19T12:00:00Z'),
    });

    expect(
      Object.fromEntries(
        snapshot.features.map(({ name, specApproval }) => [name, specApproval?.ofCurrentVersion]),
      ),
    ).toEqual({ conventions: true, core: false, stores: true });
  });
});

describe('the approvals when GitHub cannot give them', () => {
  it('uses the token of the GitHub login when there is one', async () => {
    const replay = replayFetch(recording);
    const seen = new Set<string | undefined>();

    await factsOf({
      environment: { ...environment, GH_TOKEN: '' },
      loginToken: 'gho-login',
      fetch: async (url, init) => {
        if (url.includes('api.github.com')) seen.add(init?.headers?.Authorization);
        return replay(url, init);
      },
    });

    expect([...seen]).toEqual(['Bearer gho-login']);
  });

  it('says what to set when there is no GitHub credential, and still reads the Specs', async () => {
    const reading = await readRecorded({
      environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
    });

    expect(reading).toHaveProperty('facts.specStore');
    expect('unreadable' in reading && reading.unreadable).toEqual([
      {
        source: 'approvals',
        reason: expect.stringContaining('Run "gh auth login", or set GH_TOKEN'),
        failure: 'no-credentials',
      },
    ]);
  });

  it.each([
    { status: 401, failure: 'no-credentials', says: 'GitHub rejected the token.' },
    {
      status: 403,
      failure: 'not-allowed',
      says: 'GitHub does not let this account read the issues of acme/shop.',
    },
    { status: 404, failure: 'not-found', says: 'GitHub has no repository acme/shop' },
  ])('says why when GitHub answers $status', async ({ status, says, failure }) => {
    const replay = replayFetch(recording);
    const reading = await readRecorded({
      fetch: async (url, init) =>
        url.includes('api.github.com')
          ? { status, json: async () => ({ message: 'x' }) }
          : replay(url, init),
    });

    expect(reading).toHaveProperty('facts.specStore');
    expect('unreadable' in reading && reading.unreadable).toEqual([
      { source: 'approvals', reason: expect.stringContaining(says), failure },
    ]);
  });
});
