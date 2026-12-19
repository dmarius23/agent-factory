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
const epicHistory = read('jira-af-epic-history.json');
/** The answers of Confluence and of the history of the Epics, in one recording. */
const recording: Recording = {
  ...confluence,
  exchanges: [...confluence.exchanges, ...epicHistory.exchanges],
};

const configuration: ProjectConfiguration = {
  tracker: {
    kind: 'jira',
    site: 'example.atlassian.net',
    project: 'AF',
    epicStatuses: {
      specAwaitingApproval: 'Spec awaiting approval',
      specApproved: 'Breakdown awaiting approval',
      breakdownApproved: 'Ready',
      dropped: 'Dropped',
    },
  },
  specStore: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'AgentFacto',
    parentPage: '692322305',
    requirementsPage: '692355073',
  },
};
const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };
const ANA = { name: 'Ana Pop', account: 'account-1' };
const ION = { name: 'Ion Radu', account: 'account-2' };

async function readRecorded(
  options: { recording?: Recording; configuration?: ProjectConfiguration; fetch?: HttpFetch } = {},
) {
  const source = createConfluenceSource({
    fetch: options.fetch ?? replayFetch(options.recording ?? recording),
    environment,
    pageSize: 2,
  });
  return source(options.configuration ?? configuration);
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

describe('the approvals read from the history of the Epics of Jira', () => {
  it.each([
    {
      feature: 'conventions',
      at: '2026-12-05T07:15:00Z',
      link: 'https://example.atlassian.net/browse/AF-20',
    },
    {
      feature: 'stores',
      at: '2026-12-10T09:30:00Z',
      link: 'https://example.atlassian.net/browse/AF-22',
    },
  ])(
    'returns the moment the Spec of $feature was submitted: the Epic’s last move into the Spec awaiting approval status',
    async ({ feature, at, link }) => {
      expect((await approvalsOf(feature))?.specSubmitted).toEqual({ at, link });
    },
  );

  it.each([
    {
      feature: 'conventions',
      approvals: [
        {
          by: ION,
          at: '2026-12-06T13:00:00Z',
          version: '7',
          link: 'https://example.atlassian.net/browse/AF-20',
        },
      ],
    },
    {
      feature: 'stores',
      approvals: [
        {
          by: ION,
          at: '2026-12-10T22:04:00Z',
          version: '4',
          link: 'https://example.atlassian.net/browse/AF-22',
        },
      ],
    },
  ])(
    'returns the Spec approval of $feature with who, when and the page version that was current then',
    async ({ feature, approvals }) => {
      expect((await approvalsOf(feature))?.specApprovals).toEqual(approvals);
    },
  );

  it('gives a Spec approval the version that was current at the time, not the current one', async () => {
    const { specs } = (await factsOf()).specStore ?? { specs: [] };

    expect(specs.find(({ feature }) => feature === 'core')?.version).toBe('2');
    expect((await approvalsOf('core'))?.specApprovals).toEqual([
      {
        by: ION,
        at: '2026-12-06T13:05:00Z',
        version: '1',
        link: 'https://example.atlassian.net/browse/AF-21',
      },
    ]);
  });

  it.each([
    {
      feature: 'conventions',
      approvals: [
        { by: ION, at: '2026-12-08T10:20:30Z', link: 'https://example.atlassian.net/browse/AF-20' },
      ],
    },
    {
      feature: 'stores',
      approvals: [
        { by: ANA, at: '2026-12-19T11:19:00Z', link: 'https://example.atlassian.net/browse/AF-22' },
      ],
    },
    { feature: 'core', approvals: [] },
  ])(
    'returns the breakdown approval of $feature with who and when',
    async ({ feature, approvals }) => {
      expect((await approvalsOf(feature))?.breakdownApprovals).toEqual(approvals);
    },
  );

  it('returns nothing for a Feature that was never submitted, and for an Epic that is no Feature', async () => {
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
});

describe('an edit after the approval', () => {
  const snapshotOf = async () => {
    const facts = await factsOf();
    const sources: Sources = {
      tracker: {
        features: ['conventions', 'core', 'stores'].map((name) => ({
          record: `Feature: ${name}`,
          title: name,
          dropped: false,
          link: `https://example.atlassian.net/browse/${name}`,
        })),
        tickets: [],
        questions: [],
      },
      specStore: facts.specStore ?? { specs: [] },
      approvals: facts.approvals ?? { features: [] },
      code: { unmergedBranches: [], commits: [], openPullRequests: [] },
    };
    return buildProjectSnapshot({
      configuration,
      sources,
      now: new Date('2026-12-19T12:00:00Z'),
    });
  };

  it.each([
    { feature: 'core', ofCurrentVersion: false },
    { feature: 'conventions', ofCurrentVersion: true },
    { feature: 'stores', ofCurrentVersion: true },
  ])(
    'is reported on $feature when its page has a version newer than the approved one: $ofCurrentVersion',
    async ({ feature, ofCurrentVersion }) => {
      const snapshot = await snapshotOf();

      expect(
        snapshot.features.find(({ name }) => name === feature)?.specApproval?.ofCurrentVersion,
      ).toBe(ofCurrentVersion);
    },
  );
});

describe('the approvals when Jira or the configuration cannot give them', () => {
  it('leaves the approvals to another store when the Project configuration names no Epic statuses', async () => {
    const withoutStatuses: ProjectConfiguration = {
      ...configuration,
      tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'AF' },
    };

    expect((await factsOf({ configuration: withoutStatuses })).approvals).toBeUndefined();
  });

  it('leaves the approvals to another store when the Tracker is not Jira', async () => {
    const elsewhere: ProjectConfiguration = {
      ...configuration,
      tracker: { kind: 'github-issues', repository: 'acme/shop' },
    };

    expect((await factsOf({ configuration: elsewhere })).approvals).toBeUndefined();
  });

  it.each([
    {
      status: 401,
      failure: 'no-credentials',
      says: 'Jira rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN',
    },
    {
      status: 403,
      failure: 'not-allowed',
      says: 'Jira does not let this account read the project "AF". Ask for read access to it.',
    },
    {
      status: 404,
      failure: 'not-found',
      says: 'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker"',
    },
  ])(
    'says why when Jira answers $status to the history of the Epics',
    async ({ status, says, failure }) => {
      const replay = replayFetch(recording);
      const fetch: HttpFetch = async (url, init) =>
        url.includes('/rest/api/3/search/jql')
          ? { status, json: async () => ({}) }
          : replay(url, init);

      const reading = await readRecorded({ fetch });

      // The Specs are still read: only the approvals, which Jira keeps, are unreadable.
      expect(reading).toHaveProperty('facts.specStore');
      expect('unreadable' in reading && reading.unreadable).toEqual([
        { source: 'approvals', reason: expect.stringContaining(says), failure },
      ]);
    },
  );
});
