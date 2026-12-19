import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { createStoreCache } from './cache.js';
import type { CacheFile } from './cache.js';
import { cacheSources, createCachedStores } from './cached-stores.js';
import { registerCodeSource } from './code-store.js';
import { registerConfluenceSource } from './confluence-store.js';
import { registerGitHubIssuesSource } from './github-issues-store.js';
import { registerJiraSource } from './jira-store.js';
import { registerLocalMarkdownSource } from './local-markdown-store.js';
import { defaultProbes } from './probes.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';

const load = (name: string): Recording =>
  JSON.parse(
    readFileSync(new URL(`./recordings/${name}.json`, import.meta.url), 'utf8'),
  ) as Recording;
const recordings = [
  'jira-af-search',
  'jira-af-epic-history',
  'confluence-agentfacto-specs',
  'github-acme-shop-pulls',
].map(load);
const replay = replayFetch({
  _recording: recordings[0]!._recording,
  exchanges: recordings.flatMap(({ exchanges }) => exchanges),
});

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
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
};
const environment = {
  ATLASSIAN_EMAIL: 'ana@example.com',
  ATLASSIAN_API_TOKEN: 'tok-secret-1',
  GH_TOKEN: 'ghp_secret2',
};

interface Request {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: { jql?: string; fields?: string[] };
}

/** The three systems, which change when a test says so, and a log of every request made to them. */
function systems() {
  const state = {
    jiraUpdated: '2026-12-10T09:00:00.000+0100',
    epicUpdated: '2026-12-09T09:00:00.000+0100',
    pageChanged: '2026-12-10T08:00:00.000Z',
    pullsEtag: '"pulls-1"',
    refs: 'aaa refs/remotes/origin/main',
    now: Date.parse('2026-12-19T10:00:00Z'),
    offline: false,
  };
  const requests: Request[] = [];
  const gitCalls: string[][] = [];
  const fetch: HttpFetch = async (url, init = {}) => {
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as Request['body']);
    requests.push({
      method: init.method ?? 'GET',
      url,
      headers: init.headers ?? {},
      ...(body ? { body } : {}),
    });
    if (state.offline) throw new Error('no network');
    const json = (status: number, answer: unknown, etag?: string) => ({
      status,
      json: async () => answer,
      headers: { get: (name: string) => (name.toLowerCase() === 'etag' ? (etag ?? null) : null) },
    });
    if (body?.fields?.join() === 'updated') {
      const since = /updated >= "([^"]+)"/.exec(body.jql ?? '')?.[1];
      const updated = body.jql?.includes('issuetype = Epic')
        ? state.epicUpdated
        : state.jiraUpdated;
      const mine = updated.slice(0, 16).replace('T', ' ');
      return since !== undefined && since > mine
        ? json(200, { issues: [], isLast: true })
        : json(200, {
            issues: [{ key: 'AF-51', fields: { updated } }],
            isLast: true,
          });
    }
    if (url.includes('/wiki/rest/api/content/search')) {
      return json(200, {
        results: [{ id: '693075970', version: { number: 4, when: state.pageChanged } }],
      });
    }
    if (url.includes('/pulls?state=open&per_page=100&sort=updated')) {
      return init.headers?.['If-None-Match'] === state.pullsEtag
        ? json(304, {}, state.pullsEtag)
        : json(200, [], state.pullsEtag);
    }
    return replay(url, init);
  };
  const git = async (args: string[]): Promise<string> => {
    gitCalls.push(args);
    if (args[0] === 'for-each-ref' && args[1]?.includes('objectname')) return state.refs;
    if (args[0] === 'for-each-ref') return '';
    if (args[0] === 'fetch' && state.offline) throw new Error('no network');
    return '';
  };
  return { state, requests, gitCalls, fetch, git };
}

function memoryFile(): CacheFile & { text: () => string | undefined } {
  let held: string | undefined;
  return { read: () => held, write: (text) => void (held = text), text: () => held };
}

/** The tool as `bin` builds it: the three stores, a cache in `file`, and the cached stores over them. */
function tool(world: ReturnType<typeof systems>, file: CacheFile, version = '1.0.0') {
  const registry = createSourceRegistry();
  const options = {
    fetch: world.fetch,
    environment,
    git: world.git,
    loginToken: async () => undefined,
    now: () => world.state.now,
    pageSize: 2,
  };
  registerJiraSource(registry, { ...options, pageSize: 5 });
  registerConfluenceSource(registry, options);
  registerCodeSource(registry, options);
  const stores = createCachedStores({
    registry,
    cache: createStoreCache(file, version),
    probes: defaultProbes(options),
    now: () => world.state.now,
  });
  return { registry, stores, options, cache: createStoreCache(file, version) };
}

const requestsMadeBy = (world: ReturnType<typeof systems>, after: () => Promise<unknown>) => {
  const before = world.requests.length;
  return after().then(() => world.requests.slice(before));
};

describe('load all facts', () => {
  it('reads everything the first time and keeps it in the cache', async () => {
    const world = systems();
    const file = memoryFile();
    const loaded = await tool(world, file).stores.loadAll(configuration);

    expect(loaded.unreadable).toEqual([]);
    expect(loaded.facts.tracker?.features.map(({ title }) => title)).toContain('Stores');
    expect(loaded.facts.specStore?.specs.map(({ feature }) => feature)).toContain('stores');
    expect(file.text()).toContain('"Stores"');
  });

  it('asks no system after a restart, because the cache holds what was read', async () => {
    const world = systems();
    const file = memoryFile();
    const first = await tool(world, file).stores.loadAll(configuration);

    const requests = await requestsMadeBy(world, async () => {
      const second = await tool(world, file).stores.loadAll(configuration);
      expect(second.facts).toEqual(first.facts);
    });

    expect(requests).toEqual([]);
  });

  it('reads everything again when the cache was deleted, and gets the same facts', async () => {
    const world = systems();
    const first = await tool(world, memoryFile()).stores.loadAll(configuration);
    const second = await tool(world, memoryFile()).stores.loadAll(configuration);

    expect(second.facts).toEqual(first.facts);
  });

  it('throws away a cache written by another version of the tool and reads everything again', async () => {
    const world = systems();
    const file = memoryFile();
    await tool(world, file, '1.0.0').stores.loadAll(configuration);

    const requests = await requestsMadeBy(world, () =>
      tool(world, file, '2.0.0').stores.loadAll(configuration),
    );

    expect(requests.length).toBeGreaterThan(10);
  });

  it('holds no credential in the cache file', async () => {
    const world = systems();
    const file = memoryFile();
    await tool(world, file).stores.loadAll(configuration);
    await tool(world, file).stores.refresh(configuration);

    const text = file.text() ?? '';
    for (const secret of ['tok-secret-1', 'ghp_secret2', 'ana@example.com', 'Basic ', 'Bearer ']) {
      expect(text).not.toContain(secret);
    }
  });

  it('does not keep what a source could not give, and names the sources that cannot be read', async () => {
    const world = systems();
    const file = memoryFile();
    const loaded = await tool(world, file).stores.loadAll({
      ...configuration,
      tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'NOPE' },
    });

    expect(loaded.unreadable.map(({ source }) => source)).toEqual(['tracker']);
    expect(loaded.facts.specStore).toBeDefined();
    expect(loaded.lastRead.tracker).toBeUndefined();
  });
});

describe('refresh', () => {
  it('says that nothing changed when nothing did, and gives the same facts', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    const first = await stores.loadAll(configuration);

    const refreshed = await stores.refresh(configuration);

    expect(refreshed.changed).toBe(false);
    expect(refreshed.facts).toEqual(first.facts);
  });

  it.each([
    {
      name: 'a Jira issue was updated',
      change: (w: ReturnType<typeof systems>) =>
        (w.state.jiraUpdated = '2026-12-19T09:30:00.000+0100'),
    },
    {
      name: 'a Confluence page was edited',
      change: (w: ReturnType<typeof systems>) => (w.state.pageChanged = '2026-12-19T08:30:00.000Z'),
    },
    {
      name: 'a pull request changed on GitHub',
      change: (w: ReturnType<typeof systems>) => (w.state.pullsEtag = '"pulls-2"'),
    },
    {
      name: 'a branch got a commit',
      change: (w: ReturnType<typeof systems>) => (w.state.refs = 'bbb refs/remotes/origin/main'),
    },
  ])('says that something changed when $name, and reads again what changed', async ({ change }) => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.state.now += 120_000;
    change(world);

    const refreshed = await stores.refresh(configuration);

    expect(refreshed.changed).toBe(true);
  });

  it('reads again only the source that changed', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.state.jiraUpdated = '2026-12-19T09:30:00.000+0100';

    const requests = await requestsMadeBy(world, () => stores.refresh(configuration));

    expect(requests.some(({ body }) => body?.jql === 'project = "AF" ORDER BY key ASC')).toBe(true);
    expect(requests.some(({ url }) => url.includes('/wiki/api/v2/pages/'))).toBe(false);
    expect(requests.some(({ url }) => url.includes('/pulls/12/reviews'))).toBe(false);
  });

  it('keeps the new state, so that the next refresh without changes says so', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.state.jiraUpdated = '2026-12-19T09:30:00.000+0100';
    await stores.refresh(configuration);

    expect((await stores.refresh(configuration)).changed).toBe(false);
  });

  it('asks Jira only for the issues updated since the last read', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);

    const requests = await requestsMadeBy(world, () => stores.refresh(configuration));

    expect(requests.find(({ body }) => body?.fields?.join() === 'updated')?.body?.jql).toBe(
      'project = "AF" AND updated >= "2026-12-10 09:00" ORDER BY updated DESC',
    );
  });

  it('asks Confluence only for the pages modified since the last read', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);

    const requests = await requestsMadeBy(world, () => stores.refresh(configuration));

    const asked = requests.find(({ url }) => url.includes('/wiki/rest/api/content/search'));
    expect(decodeURIComponent(asked?.url ?? '')).toContain('lastmodified >= "2026-12-09"');
  });

  it('asks GitHub with a conditional request, which an unchanged answer does not cost', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);

    const requests = await requestsMadeBy(world, () => stores.refresh(configuration));

    const asked = requests.find(({ url }) => url.includes('/pulls?state=open&per_page=100'));
    expect(asked?.headers['If-None-Match']).toBe('"pulls-1"');
  });

  it.each([
    {
      store: 'the Jira store',
      budget: 1,
      match: (r: Request) => r.url.includes('/rest/api/3/') && !r.body?.jql?.includes('Epic'),
    },
    {
      store: 'the Confluence store (its pages, and the Epics that carry the approvals)',
      budget: 2,
      match: (r: Request) => r.url.includes('/wiki/') || r.body?.jql?.includes('Epic') === true,
    },
    {
      store: 'the code store',
      budget: 1,
      match: (r: Request) => r.url.startsWith('https://api.github.com'),
    },
  ])(
    'stays within $budget request(s) to $store when nothing changed',
    async ({ budget, match }) => {
      const world = systems();
      const { stores } = tool(world, memoryFile());
      await stores.loadAll(configuration);

      const requests = await requestsMadeBy(world, () => stores.refresh(configuration));

      expect(requests.filter(match).length).toBeLessThanOrEqual(budget);
    },
  );

  it('changes nothing in the working tree: git is only asked to fetch and to list references', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.gitCalls.length = 0;
    world.state.now += 120_000;

    await stores.refresh(configuration);

    expect(world.gitCalls.map(([verb]) => verb)).toEqual(['fetch', 'for-each-ref']);
  });

  it('reads everything of a source when its probe fails, and reports the reason when it cannot', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.state.offline = true;

    const refreshed = await stores.refresh(configuration);

    expect(refreshed.unreadable.map(({ source }) => source).sort()).toEqual([
      'approvals',
      'code',
      'spec-store',
      'tracker',
    ]);
  });
});

describe('last read', () => {
  it.each(['tracker', 'spec-store', 'approvals', 'code'] as const)(
    'every source reports when it was read: %s',
    async (source) => {
      const world = systems();
      const loaded = await tool(world, memoryFile()).stores.loadAll(configuration);

      expect(loaded.lastRead[source]).toBe('2026-12-19T10:00:00Z');
    },
  );

  it('moves forward when a refresh finds nothing changed, because the data was confirmed current', async () => {
    const world = systems();
    const { stores } = tool(world, memoryFile());
    await stores.loadAll(configuration);
    world.state.now = Date.parse('2026-12-19T10:05:00Z');

    const refreshed = await stores.refresh(configuration);

    expect(refreshed.lastRead.tracker).toBe('2026-12-19T10:05:00Z');
  });

  it('is the time of the last read also after a restart', async () => {
    const world = systems();
    const file = memoryFile();
    await tool(world, file).stores.loadAll(configuration);
    world.state.now = Date.parse('2026-12-19T11:00:00Z');

    const loaded = await tool(world, file).stores.loadAll(configuration);

    expect(loaded.lastRead.code).toBe('2026-12-19T10:00:00Z');
  });
});

describe('the sources of the command line', () => {
  it('answer from the cache when nothing changed, with the time they were read', async () => {
    const world = systems();
    const file = memoryFile();
    const first = tool(world, file);
    cacheSources(first.registry, {
      cache: first.cache,
      probes: defaultProbes(first.options),
      now: () => world.state.now,
    });
    const source = first.registry.findAsync('tracker', 'jira')!;
    const one = await source(configuration);

    const requests = await requestsMadeBy(world, async () => {
      expect(await source(configuration)).toEqual(one);
    });

    expect(requests).toHaveLength(1);
    expect(one).toMatchObject({ lastRead: '2026-12-19T10:00:00Z' });
  });
});

describe('the refresh budget of the stores without a probe', () => {
  const tracked = (kind: 'local-markdown' | 'github-issues'): ProjectConfiguration => ({
    tracker:
      kind === 'local-markdown' ? { kind, folder: '.scratch' } : { kind, repository: 'acme/shop' },
    code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
  });

  it.each([
    {
      store: 'the local markdown store',
      kind: 'local-markdown' as const,
      recording: 'shop-sample-github-files',
      register: registerLocalMarkdownSource,
      budget: 18,
    },
    {
      store: 'the GitHub issues store',
      kind: 'github-issues' as const,
      recording: 'shop-sample-github-issues',
      register: registerGitHubIssuesSource,
      budget: 13,
    },
  ])(
    'reads $store again on a refresh, with $budget requests to GitHub',
    async ({ kind, recording, register, budget }) => {
      const replayed = replayFetch(load(recording));
      const requests: string[] = [];
      const fetch: HttpFetch = async (url, init) => (requests.push(url), replayed(url, init));
      const registry = createSourceRegistry();
      register(registry, {
        fetch,
        environment: { GH_TOKEN: 'ghp-1' },
        loginToken: async () => undefined,
      });
      const stores = createCachedStores({
        registry,
        cache: createStoreCache(memoryFile(), '1.0.0'),
        probes: {},
      });
      const config = tracked(kind);

      await stores.loadAll(config);
      const first = requests.length;
      const refreshed = await stores.refresh(config);

      expect(first).toBe(budget);
      expect(requests.length - first).toBe(first);
      expect(refreshed.changed).toBe(true);
    },
  );
});
