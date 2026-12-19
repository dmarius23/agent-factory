import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import { createJiraSource, registerJiraSource } from './jira-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'AF' },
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

    expect(features).toEqual([
      {
        record: 'Feature: conventions\n\nThe conventions of the project.',
        title: 'Conventions',
        owner: { name: 'Ana Pop', account: 'account-1' },
        dropped: false,
        link: 'https://example.atlassian.net/browse/AF-20',
      },
      {
        record:
          'Feature: core\n\nDepends on: conventions@spec-approved\n\nThe core of the project.',
        title: 'Core',
        owner: { name: 'Ana Pop', account: 'account-1' },
        dropped: false,
        link: 'https://example.atlassian.net/browse/AF-21',
      },
      {
        record: 'Feature: stores\n\nDepends on: core@spec-approved\n\nThe stores of the project.',
        title: 'Stores',
        owner: { name: 'Ion Radu', account: 'account-2' },
        dropped: false,
        link: 'https://example.atlassian.net/browse/AF-22',
      },
    ]);
  });

  it('leaves out an Epic without a Feature line, such as the wayfinder map', async () => {
    const { features } = await trackerOf();

    expect(features.map(({ link }) => link)).not.toContain(
      'https://example.atlassian.net/browse/AF-4',
    );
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
        blockedBy: [],
        link: 'https://example.atlassian.net/browse/AF-46',
      },
    ]);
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
      'Jira rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.',
    ],
    [403, 'Jira does not let this account read the project "AF". Ask for read access to it.'],
    [
      404,
      'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker" in docs/agents/issue-tracker.md.',
    ],
  ])(
    'is unavailable, with the way to put it right, when Jira answers %i',
    async (status, reason) => {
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

      expect(reading).toEqual({ unavailable: reason });
    },
  );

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
