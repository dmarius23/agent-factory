import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { parseArtifact } from '../conventions/index.js';
import { createConfluenceSource, registerConfluenceSource } from './confluence-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/confluence-agentfacto-specs.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  specStore: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'AgentFacto',
    parentPage: '692322305',
    requirementsPage: '692355073',
  },
};
const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };

async function readRecorded(
  options: {
    environment?: Record<string, string>;
    recording?: Recording;
    configuration?: ProjectConfiguration;
  } = {},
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
  const source = createConfluenceSource({
    fetch,
    environment: options.environment ?? environment,
    pageSize: 2,
  });
  return { reading: await source(options.configuration ?? configuration), requests };
}

async function specStoreOf(options?: Parameters<typeof readRecorded>[0]) {
  const { reading } = await readRecorded(options);
  if (!('facts' in reading) || reading.facts.specStore === undefined) {
    throw new Error(`The Confluence store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.specStore;
}

const refused = (status: number, path: string): Recording => ({
  ...recording,
  exchanges: [{ request: { method: 'GET', path }, response: { status, body: {} } }],
});

describe('the Confluence store reads Specs', () => {
  it('returns one Spec for each page under the parent page that names a Feature, matched by that name and not by the title', async () => {
    const { specs } = await specStoreOf();

    expect(specs.map(({ feature }) => feature)).toEqual(['stores', 'core', 'conventions']);
    expect(specs.map(({ link }) => link)).toEqual([
      'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/693075970/AF-22+Stores',
      'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/693075971/Core+the+rules+of+the+factory',
      'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/693075972/AF-20+Conventions',
    ]);
  });

  it('leaves out a page without a Feature row or line', async () => {
    const { specs } = await specStoreOf();

    expect(specs.map(({ link }) => link)).not.toContain(
      'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/693075973/Notes+on+writing+Features',
    );
  });

  it('turns the two-column header table into Key: value lines, and keeps the code block marked as code', async () => {
    const { specs } = await specStoreOf();

    const text = specs[0]?.text ?? '';
    expect(text.split('\n\n').slice(0, 2)).toEqual([
      'Feature: stores\nEpic: AF-22',
      '## Problem statement',
    ]);
    expect(text).toContain('```mermaid\nflowchart LR\n  C[Confluence] --> X[Facts]\n```');
  });

  it('reads the User stories, each with the Traces to line under it', async () => {
    const { specs } = await specStoreOf();

    const parsed = parseArtifact(specs[0]?.text ?? '', 'spec');
    expect(parsed.ids.filter(({ kind }) => kind === 'user-story').map(({ id }) => id)).toEqual([
      'S21',
      'S22',
    ]);
    expect(
      parsed.lines.flatMap((line) =>
        line.kind === 'traces-to' ? [[line.userStory, line.targets.map(({ id }) => id)]] : [],
      ),
    ).toEqual([
      [21, ['REQ-7']],
      [22, ['REQ-8']],
    ]);
  });
});

describe('the Confluence store reads the version of a Spec', () => {
  it('returns the page version, who edited it last and when, in UTC without fractions of a second', async () => {
    const { specs } = await specStoreOf();

    expect(
      specs.map(({ version, editedAt, editedBy }) => ({ version, editedAt, editedBy })),
    ).toEqual([
      {
        version: '4',
        editedAt: '2026-12-10T09:14:22Z',
        editedBy: { name: 'Ana Pop', account: 'account-1' },
      },
      {
        version: '2',
        editedAt: '2026-12-08T16:02:05Z',
        editedBy: { name: 'Ana Pop', account: 'account-1' },
      },
      {
        version: '7',
        editedAt: '2026-12-05T11:30:00Z',
        editedBy: { name: 'Ana Pop', account: 'account-1' },
      },
    ]);
  });

  it('names the editor by the account when Confluence does not tell the name', async () => {
    const withoutUser: Recording = {
      ...recording,
      exchanges: recording.exchanges.filter(({ request }) => !request.path.includes('/user?')),
    };

    const { specs } = await specStoreOf({ recording: withoutUser });

    expect(specs[0]?.editedBy).toEqual({ name: 'account-1', account: 'account-1' });
  });
});

describe('the Confluence store reads the Requirements', () => {
  it('returns the text of the Requirements page, with its link', async () => {
    const { requirements } = await specStoreOf();

    expect(requirements).toEqual({
      text: [
        '# Requirements',
        'ID: Requirement\nREQ-1: The tool reads IDs and linking lines.\nREQ-2: The tool works out the Feature status.\nREQ-7: The tool finds the Spec of each Feature.\nREQ-8: The tool shows the version of a Spec.',
      ].join('\n\n'),
      link: 'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/692355073/Requirements',
    });
  });

  it('declares each Requirement so that the Requirements are found', async () => {
    const { requirements } = await specStoreOf();

    const parsed = parseArtifact(requirements?.text ?? '', 'requirements-list');
    expect(parsed.ids.map(({ id }) => id)).toEqual(['REQ-1', 'REQ-2', 'REQ-7', 'REQ-8']);
  });

  it('leaves the Requirements out when the Project names no Requirements page', async () => {
    const { requirements } = await specStoreOf({
      configuration: {
        specStore: {
          kind: 'confluence',
          site: 'example.atlassian.net',
          space: 'AgentFacto',
          parentPage: '692322305',
        },
      },
    });

    expect(requirements).toBeUndefined();
  });
});

describe('the Confluence store signs in and fails with a reason', () => {
  it('sends the email and the token as Basic authorization to the site, and follows the pages of the answer', async () => {
    const { requests } = await readRecorded();

    expect(requests[0]?.url).toBe(
      'https://example.atlassian.net/wiki/api/v2/pages/692322305/children?limit=2',
    );
    expect(requests[1]?.url).toBe(
      'https://example.atlassian.net/wiki/api/v2/pages/692322305/children?limit=2&cursor=eyJpZCI6IjY5MzA3NTk3MSJ9',
    );
    expect(requests[0]?.headers?.Authorization).toBe(
      `Basic ${Buffer.from('ana@example.com:tok-1').toString('base64')}`,
    );
  });

  it('goes through the gateway of Atlassian for Confluence when the environment has a cloud ID', async () => {
    const { requests } = await readRecorded({
      environment: { ...environment, ATLASSIAN_CLOUD_ID: 'cloud-1' },
    });

    expect(requests[0]?.url).toBe(
      'https://api.atlassian.com/ex/confluence/cloud-1/wiki/api/v2/pages/692322305/children?limit=2',
    );
  });

  it.each([['ATLASSIAN_EMAIL'], ['ATLASSIAN_API_TOKEN']])(
    'is unavailable, saying that %s is not set, and asks nothing',
    async (name) => {
      const { [name]: _left, ...rest } = environment as Record<string, string>;

      const { reading, requests } = await readRecorded({ environment: rest });

      expect(requests).toEqual([]);
      expect(reading).toMatchObject({ unavailable: expect.stringContaining(`${name} is not set`) });
    },
  );

  it.each([
    [
      401,
      'no-credentials',
      'Confluence rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.',
    ],
    [
      403,
      'not-allowed',
      'Confluence does not let this account read the page 692322305 of the space "AgentFacto". Ask for read access to the space.',
    ],
    [
      404,
      'not-found',
      'Confluence has no page 692322305 on example.atlassian.net. Correct "parent-page" under "spec-store" in docs/agents/issue-tracker.md.',
    ],
    [
      429,
      'limited',
      'Confluence limits the requests of this account at the moment. Wait a minute and run the tool again.',
    ],
  ])(
    'is unavailable, with the way to put it right, when Confluence answers %i',
    async (status, failure, reason) => {
      const { reading } = await readRecorded({
        recording: refused(status, '/wiki/api/v2/pages/692322305/children?limit=2'),
      });

      expect(reading).toEqual({ unavailable: reason, failure });
    },
  );

  it('names the space when Confluence has no such space, and not the page', async () => {
    const { reading } = await readRecorded({
      recording: {
        ...recording,
        exchanges: [
          {
            request: { method: 'GET', path: '/wiki/api/v2/pages/692322305/children?limit=2' },
            response: { status: 404, body: {} },
          },
          {
            request: { method: 'GET', path: '/wiki/api/v2/spaces?keys=AgentFacto' },
            response: { status: 200, body: { results: [] } },
          },
        ],
      },
    });

    expect(reading).toEqual({
      failure: 'not-found',
      unavailable:
        'Confluence has no space "AgentFacto" on example.atlassian.net. Correct "space" under "spec-store" in docs/agents/issue-tracker.md.',
    });
  });

  it('names the Requirements page when that is the one Confluence does not find', async () => {
    const { reading } = await readRecorded({
      recording: {
        ...recording,
        exchanges: [
          ...recording.exchanges.filter(({ request }) => !request.path.includes('692355073')),
          {
            request: {
              method: 'GET',
              path: '/wiki/api/v2/pages/692355073?body-format=atlas_doc_format',
            },
            response: { status: 404, body: {} },
          },
        ],
      },
    });

    expect(reading).toEqual({
      failure: 'not-found',
      unavailable:
        'Confluence has no page 692355073 on example.atlassian.net. Correct "requirements-page" under "spec-store" in docs/agents/issue-tracker.md.',
    });
  });

  it('is unavailable, saying where it looked, when the network fails', async () => {
    const source = createConfluenceSource({
      fetch: async () => {
        throw new Error('offline');
      },
      environment,
    });

    expect(await source(configuration)).toEqual({
      failure: 'no-network',
      unavailable:
        'Confluence could not be reached at example.atlassian.net. Check the network and the "site" under "spec-store" in docs/agents/issue-tracker.md.',
    });
  });

  it('is unavailable for a Spec store of another kind', async () => {
    const { reading } = await readRecorded({
      configuration: { specStore: { kind: 'repository-files', folder: 'docs/specs' } },
    });

    expect(reading).toMatchObject({ unavailable: expect.stringContaining('"confluence"') });
  });

  it('never puts the token in what it says', async () => {
    const { reading } = await readRecorded({
      recording: refused(401, '/wiki/api/v2/pages/692322305/children?limit=2'),
    });

    expect(JSON.stringify(reading)).not.toContain('tok-1');
  });
});

describe('registerConfluenceSource', () => {
  it('registers the source for the Spec stores of kind confluence', () => {
    const registry = createSourceRegistry();

    registerConfluenceSource(registry, { fetch: replayFetch(recording), environment });

    expect(registry.findAsync('spec-store', 'confluence')).toBeTypeOf('function');
  });
});
