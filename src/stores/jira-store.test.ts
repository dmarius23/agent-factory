import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import { buildProjectSnapshot } from '../core/index.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import { createJiraSource, registerJiraSource } from './jira-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  tracker: {
    kind: 'jira',
    site: 'example.atlassian.net',
    project: 'AF',
    epicStatuses: {
      specAwaitingApproval: 'Spec awaiting approval',
      specApproved: 'Breakdown awaiting approval',
      breakdownApproved: 'Ready',
      dropped: "Won't Do",
    },
  },
};
const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };

/** What the Jira source reads from the recording, with the requests it made. */
async function readRecorded(
  options: { environment?: Record<string, string>; recording?: Recording } = {},
): Promise<{
  reading: StoreReading;
  requests: { url: string; headers?: Record<string, string> }[];
}> {
  const replay = replayFetch(options.recording ?? recording);
  const requests: { url: string; headers?: Record<string, string> }[] = [];
  const fetch: HttpFetch = async (url, init) => {
    requests.push({ url, ...(init?.headers === undefined ? {} : { headers: init.headers }) });
    return replay(url, init);
  };
  const source = createJiraSource({
    fetch,
    environment: options.environment ?? environment,
    pageSize: 5,
  });
  return { reading: await source(configuration), requests };
}

async function trackerOf(options?: Parameters<typeof readRecorded>[0]) {
  const { reading } = await readRecorded(options);
  if (!('facts' in reading) || reading.facts.tracker === undefined) {
    throw new Error(`The Jira store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.tracker;
}

describe('the Jira store reads Features', () => {
  it('returns every Epic whose description opens with a Feature line, with its title, owner and Depends on lines', async () => {
    const { features } = await trackerOf();

    expect(features.filter(({ record }) => record.startsWith('Feature:'))).toEqual([
      {
        record: 'Feature: conventions\n\nThe conventions of the project.',
        title: 'Conventions',
        owner: { name: 'Ana Pop', account: 'account-1' },
        dropped: false,
        status: 'Shipped',
        link: 'https://example.atlassian.net/browse/AF-20',
      },
      {
        record:
          'Feature: core\n\nDepends on: conventions@spec-approved\n\nThe core of the project.',
        title: 'Core',
        owner: { name: 'Ana Pop', account: 'account-1' },
        dropped: false,
        status: 'Shipped',
        link: 'https://example.atlassian.net/browse/AF-21',
      },
      {
        record: 'Feature: stores\n\nDepends on: core@spec-approved\n\nThe stores of the project.',
        title: 'Stores',
        owner: { name: 'Ion Radu', account: 'account-2' },
        dropped: false,
        status: 'Ready',
        link: 'https://example.atlassian.net/browse/AF-22',
      },
      {
        record: 'Feature: payments\n\nDropped before it started.',
        title: 'Payments',
        owner: { name: 'Ion Radu', account: 'account-2' },
        dropped: true,
        status: "Won't Do",
        link: 'https://example.atlassian.net/browse/AF-23',
      },
    ]);
  });

  it.each([
    ['AF-20', false],
    ['AF-21', false],
    ['AF-22', false],
    ['AF-23', true],
    ['AF-24', false],
  ])(
    'says that the Epic %s is dropped: %s, by the Epic status that the configuration names as dropped',
    async (key, dropped) => {
      const { features } = await trackerOf();

      expect(features.find(({ link }) => link.endsWith(`/${key}`))?.dropped).toBe(dropped);
    },
  );

  it('drops no Feature when the configuration names no dropped Epic status', async () => {
    const replay = replayFetch(recording);
    const source = createJiraSource({ fetch: replay, environment, pageSize: 5 });

    const reading = await source({
      tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'AF' },
    });

    expect(
      'facts' in reading && reading.facts.tracker?.features.map(({ dropped }) => dropped),
    ).toEqual([false, false, false, false, false, false]);
  });

  it.each([
    [
      'AF-4',
      'Destination: a map of the extension.',
      'Wayfinder map of the extension',
      'In progress',
    ],
    ['AF-24', 'Some notes that name no Feature.', 'Loose notes', 'To Do'],
  ])(
    'hands on the Epic %s, which has no Feature line, with its text and link, so that it is reported and not skipped',
    async (key, record, title, status) => {
      const { features } = await trackerOf();

      expect(features.find(({ link }) => link.endsWith(`/${key}`))).toEqual({
        record,
        title,
        dropped: false,
        status,
        link: `https://example.atlassian.net/browse/${key}`,
      });
    },
  );

  it('lets core report each Epic without a Feature line, with the link that opens it', async () => {
    const tracker = await trackerOf();

    const snapshot = buildProjectSnapshot({
      configuration,
      sources: {
        tracker,
        specStore: { specs: [] },
        code: { unmergedBranches: [], commits: [], openPullRequests: [] },
        approvals: { features: [] },
      },
      now: new Date('2026-12-19T10:00:00Z'),
    });

    expect(
      snapshot.problems
        .filter(({ code }) => code === 'feature-line-missing')
        .map(({ link }) => link),
    ).toEqual([
      'https://example.atlassian.net/browse/AF-4',
      'https://example.atlassian.net/browse/AF-24',
    ]);
  });
});

describe('the Jira store reads Tickets', () => {
  it('returns every Story under such an Epic with its text, title, Jira status, assignee and link', async () => {
    const { tickets } = await trackerOf();

    expect(tickets).toEqual([
      {
        text: 'conventions.T1\n\nTraces to: conventions/S1\n\nRead IDs and lines.',
        title: 'Read IDs and lines',
        status: 'Done',
        assignee: { name: 'Ana Pop', account: 'account-1' },
        blockedBy: [],
        link: 'https://example.atlassian.net/browse/AF-30',
      },
      {
        text: 'core.T1\n\nTraces to: core/S1, core/S2\n\nWork out the Feature status.',
        title: 'Work out the Feature status',
        status: 'In build',
        assignee: { name: 'Ion Radu', account: 'account-2' },
        blockedBy: [],
        link: 'https://example.atlassian.net/browse/AF-31',
      },
      {
        text: 'stores.T1\n\nTraces to: stores/S1, stores/S15\n\nRead Features and Tickets from Jira.',
        title: 'Read Features and Tickets from Jira',
        status: 'Ready for agent',
        assignee: { name: 'Ana Pop', account: 'account-1' },
        blockedBy: [],
        link: 'https://example.atlassian.net/browse/AF-45',
      },
      {
        text: 'stores.T2\n\nTraces to: stores/S16\n\nRead Questions and blockers.',
        title: 'Read Questions and blockers',
        status: 'Draft',
        blockedBy: ['https://example.atlassian.net/browse/AF-45'],
        link: 'https://example.atlassian.net/browse/AF-46',
      },
      {
        text: 'stores.T3\n\nTraces to: stores/S21\n\nRead Specs from Confluence.',
        title: 'Read Specs from Confluence',
        status: 'Draft',
        assignee: { name: 'Ion Radu', account: 'account-2' },
        blockedBy: [
          'https://example.atlassian.net/browse/AF-46',
          'https://example.atlassian.net/browse/AF-45',
        ],
        link: 'https://example.atlassian.net/browse/AF-47',
      },
    ]);
  });
});

describe('the Jira store reads the blockers of a Ticket from the Blocks links', () => {
  it.each([
    ['AF-45', []],
    ['AF-46', ['AF-45']],
    ['AF-47', ['AF-46', 'AF-45']],
  ])(
    'gives the Tickets that block %s: the ones its links say it "is blocked by", and not the ones it blocks or merely relates to',
    async (key, blockers) => {
      const { tickets } = await trackerOf();

      expect(
        tickets
          .find(({ link }) => link.endsWith(`/${key}`))
          ?.blockedBy.map((link) => link.slice(-5)),
      ).toEqual(blockers);
    },
  );
});

describe('the Jira store reads Questions', () => {
  it('returns the Question issues and the Tasks labelled question under an Epic, with text, open or answered, assignee and link', async () => {
    const { questions } = await trackerOf();

    expect(questions).toEqual([
      {
        text: 'stores.Q1\n\nJira and Confluence first?',
        open: true,
        assignee: { name: 'Ion Radu', account: 'account-2' },
        link: 'https://example.atlassian.net/browse/AF-60',
      },
      {
        text: 'stores.Q2\n\nClassic or scoped tokens?',
        open: false,
        assignee: { name: 'Ana Pop', account: 'account-1' },
        link: 'https://example.atlassian.net/browse/AF-61',
      },
      {
        text: 'stores.Q3\n\nWho approves from the dashboard?',
        open: true,
        link: 'https://example.atlassian.net/browse/AF-62',
      },
    ]);
  });

  it('leaves out a Task that is not labelled question', async () => {
    const { questions } = await trackerOf();

    expect(questions.map(({ link }) => link)).not.toContain(
      'https://example.atlassian.net/browse/AF-8',
    );
  });
});

describe('the Jira store signs in', () => {
  it('sends the email and the token of the environment as Basic authorization to the address of the site', async () => {
    const { requests } = await readRecorded();

    expect(requests[0]?.url).toBe('https://example.atlassian.net/rest/api/3/search/jql');
    expect(requests[0]?.headers?.Authorization).toBe(
      `Basic ${Buffer.from('ana@example.com:tok-1').toString('base64')}`,
    );
  });

  it('goes through the gateway of Atlassian when the environment has a cloud ID, for a scoped token', async () => {
    const { requests } = await readRecorded({
      environment: { ...environment, ATLASSIAN_CLOUD_ID: 'cloud-1' },
    });

    expect(requests[0]?.url).toBe(
      'https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/search/jql',
    );
  });

  it.each([['ATLASSIAN_EMAIL'], ['ATLASSIAN_API_TOKEN']])(
    'is unavailable, saying that %s is not set, and asks nothing when a credential is missing',
    async (name) => {
      const { [name]: _left, ...rest } = environment as Record<string, string>;

      const { reading, requests } = await readRecorded({ environment: rest });

      expect(requests).toEqual([]);
      expect(reading).toMatchObject({
        unavailable: expect.stringContaining(`${name} is not set`),
      });
    },
  );

  it.each([
    [
      401,
      'no-credentials',
      'Jira rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.',
    ],
    [
      403,
      'not-allowed',
      'Jira does not let this account read the project "AF". Ask for read access to it.',
    ],
    [
      404,
      'not-found',
      'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker" in docs/agents/issue-tracker.md.',
    ],
  ])(
    'is unavailable, with the way to put it right, when Jira answers %i',
    async (status, failure, reason) => {
      const refused: Recording = {
        ...recording,
        exchanges: [
          {
            request: { method: 'POST', path: '/rest/api/3/search/jql' },
            response: { status, body: {} },
          },
        ],
      };

      const { reading } = await readRecorded({ recording: refused });

      expect(reading).toEqual({ unavailable: reason, failure });
    },
  );

  it('says that the project is unknown when Jira answers 400 to the search, as it does for an unknown project key', async () => {
    const { reading } = await readRecorded({
      recording: {
        ...recording,
        exchanges: [
          {
            request: { method: 'POST', path: '/rest/api/3/search/jql' },
            response: {
              status: 400,
              body: { errorMessages: ["The value 'ZZ' does not exist for the field 'project'."] },
            },
          },
        ],
      },
    });

    expect(reading).toEqual({
      failure: 'not-found',
      unavailable:
        'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker" in docs/agents/issue-tracker.md.',
    });
  });

  it('reports a limit, a missing network and a server error with their reasons', async () => {
    const answers = async (status: number) =>
      (
        await readRecorded({
          recording: {
            ...recording,
            exchanges: [
              {
                request: { method: 'POST', path: '/rest/api/3/search/jql' },
                response: { status, body: {} },
              },
            ],
          },
        })
      ).reading;
    const offline = createJiraSource({
      fetch: async () => {
        throw new Error('offline');
      },
      environment,
    });

    expect(await answers(429)).toMatchObject({ failure: 'limited' });
    expect(await answers(503)).toMatchObject({ failure: 'no-network' });
    expect(await offline(configuration)).toMatchObject({ failure: 'no-network' });
  });

  it('never puts the token in what it says', async () => {
    const { reading } = await readRecorded({
      recording: {
        ...recording,
        exchanges: [
          {
            request: { method: 'POST', path: '/rest/api/3/search/jql' },
            response: { status: 401, body: {} },
          },
        ],
      },
    });

    expect(JSON.stringify(reading)).not.toContain('tok-1');
  });
});

describe('the Jira store reads with one paged search', () => {
  it('asks for the issues of the project page by page, and nothing else', async () => {
    const { requests } = await readRecorded();

    expect(requests.map(({ url }) => url)).toEqual([
      'https://example.atlassian.net/rest/api/3/search/jql',
      'https://example.atlassian.net/rest/api/3/search/jql',
      'https://example.atlassian.net/rest/api/3/search/jql',
    ]);
  });
});

describe('the store is chosen by the kind of the Project configuration', () => {
  it('is registered for the Tracker of kind jira and for no other kind', () => {
    const registry = createSourceRegistry();

    registerJiraSource(registry, { fetch: replayFetch(recording), environment });

    expect(registry.findAsync('tracker', 'jira')).toBeTypeOf('function');
    expect(registry.findAsync('tracker', 'github-issues')).toBeUndefined();
    expect(registry.findAsync('spec-store', 'jira')).toBeUndefined();
  });

  it('is unavailable for a Project configuration whose Tracker is of another kind', async () => {
    const source = createJiraSource({ fetch: replayFetch(recording), environment });

    expect(await source({ tracker: { kind: 'github-issues', repository: 'acme/shop' } })).toEqual({
      unavailable:
        'The Jira store reads a Tracker of kind "jira", and this Project configuration names another kind.',
    });
  });
});
