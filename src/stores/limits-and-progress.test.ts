import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { Progress } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { createStoreCache } from './cache.js';
import type { CacheFile } from './cache.js';
import { createCachedStores } from './cached-stores.js';
import { registerJiraSource } from './jira-store.js';
import { limitAwareFetch } from './limits.js';
import type { Probe } from './probes.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';

const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-secret-1' };
const configuration: ProjectConfiguration = {
  tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'AF' },
};
const START = Date.parse('2026-12-19T10:00:00Z');

const recording = (name: string): Recording =>
  JSON.parse(
    readFileSync(new URL(`./recordings/${name}.json`, import.meta.url), 'utf8'),
  ) as Recording;
const search = replayFetch(recording('jira-af-search'));
const limitAnswer = replayFetch(recording('jira-af-limited'));

function memoryFile(): CacheFile {
  let held: string | undefined;
  return { read: () => held, write: (text) => void (held = text) };
}

/** A Jira that changed when the test says so, a limit that comes when the test says so, and a clock only the sleep and the test move. */
function world(base: HttpFetch = search, pageSize = 5) {
  const state = {
    now: START,
    changed: false,
    limit: 0,
    sleeps: [] as number[],
    requests: 0,
    onSleep: async () => {},
  };
  const raw: HttpFetch = async (url, init) => {
    state.requests++;
    if (state.limit > 0) {
      state.limit--;
      return limitAnswer(url, init);
    }
    return base(url, init);
  };
  const limits = limitAwareFetch(raw, {
    now: () => state.now,
    sleep: async (ms) => {
      state.sleeps.push(ms);
      await state.onSleep();
      state.now += ms;
    },
  });
  const probe: Probe = { mark: async () => 'm1', changed: async () => state.changed };
  const file = memoryFile();
  const tool = () => {
    const registry = createSourceRegistry();
    registerJiraSource(registry, { fetch: limits.fetch, environment, pageSize });
    return createCachedStores({
      registry,
      cache: createStoreCache(file, '1.0.0'),
      probes: { 'tracker:jira': probe },
      now: () => state.now,
      limits: limits.watch,
    });
  };
  return { state, tool };
}

describe('a limit with a waiting time', () => {
  it.each(['loadAll', 'refresh'] as const)(
    'serves what it holds while it waits, and reports the tracker as limited with the age of the data, on %s',
    async (operation) => {
      const w = world();
      const stores = w.tool();
      const first = await stores.loadAll(configuration);
      w.state.now += 120_000;
      w.state.changed = true;
      w.state.limit = 1;
      let during: Awaited<ReturnType<typeof stores.loadAll>> | undefined;
      w.state.onSleep = async () => {
        during = await stores[operation](configuration);
      };

      const after = await stores.refresh(configuration);

      expect(w.state.sleeps).toEqual([30_000]);
      expect(during?.facts).toEqual(first.facts);
      expect(during?.unreadable).toEqual([]);
      expect(during?.limited).toEqual({
        tracker: { ageSeconds: 120, retryAt: '2026-12-19T10:02:30Z' },
      });
      expect(after.changed).toBe(true);
      expect(after.unreadable).toEqual([]);
      expect(after.limited).toEqual({});
    },
  );

  it('does not report a source as limited when nothing limits it', async () => {
    const stores = world().tool();

    expect((await stores.loadAll(configuration)).limited).toEqual({});
  });

  it('serves the cache and reports the source as limited when the limit lasts, instead of an error', async () => {
    const w = world();
    const stores = w.tool();
    const first = await stores.loadAll(configuration);
    w.state.now += 300_000;
    w.state.changed = true;
    w.state.limit = 99;

    const after = await stores.refresh(configuration);

    expect(after.facts).toEqual(first.facts);
    expect(after.unreadable).toEqual([]);
    expect(after.limited).toEqual({ tracker: { ageSeconds: 390 } });
  });

  it('reports the source as unreadable with the reason limited when there is nothing to serve', async () => {
    const w = world();
    w.state.limit = 99;

    const loaded = await w.tool().loadAll(configuration);

    expect(loaded.facts).toEqual({});
    expect(loaded.unreadable.map(({ source, failure }) => [source, failure])).toEqual([
      ['tracker', 'limited'],
    ]);
  });
});

/** A Jira project with `features` Features, each with two Tickets, that answers in pages of `size`. */
function generatedProject(features: number, size: number) {
  const issues = Array.from({ length: features }, (_, index) => {
    const n = index + 1;
    const epic = {
      id: `${1000 + n * 3}`,
      key: `AF-${n * 3}`,
      fields: {
        summary: `Feature number ${n}`,
        description: `Feature: feature-${n}`,
        issuetype: { name: 'Epic' },
        status: { name: 'Spec in progress' },
      },
    };
    const stories = [1, 2].map((t) => ({
      id: `${1000 + n * 3 + t}`,
      key: `AF-${n * 3 + t}`,
      fields: {
        summary: `Ticket ${t} of feature ${n}`,
        description: `feature-${n}.T${t}\n\nTraces to: feature-${n}/S1`,
        issuetype: { name: 'Story' },
        status: { name: 'Ready for agent' },
        parent: { key: epic.key },
      },
    }));
    return [epic, ...stories];
  }).flat();
  const pages: HttpFetch = async (_url, init = {}) => {
    const { nextPageToken } = JSON.parse(init.body ?? '{}') as { nextPageToken?: string };
    const from = nextPageToken === undefined ? 0 : Number(nextPageToken);
    const to = from + size;
    return {
      status: 200,
      json: async () => ({
        issues: issues.slice(from, to),
        isLast: to >= issues.length,
        ...(to >= issues.length ? {} : { nextPageToken: String(to) }),
      }),
    };
  };
  return { pages, issues: issues.length };
}

describe('a large first load', () => {
  const FEATURES = 400;

  it('reports its progress to the caller after every page, and finds every Feature', async () => {
    const project = generatedProject(FEATURES, 100);
    const w = world(project.pages, 100);
    const progress: Progress[] = [];

    const loaded = await w.tool().loadAll(configuration, { onProgress: (p) => progress.push(p) });

    expect(loaded.facts.tracker?.features).toHaveLength(FEATURES);
    expect(loaded.facts.tracker?.tickets).toHaveLength(FEATURES * 2);
    expect(progress.map(({ store, loaded: n }) => [store, n])).toEqual(
      Array.from({ length: 12 }, (_, page) => ['tracker', (page + 1) * 100]),
    );
    expect(progress.at(-1)).toEqual({ store: 'tracker', loaded: 1200, finished: true });
    expect(progress.slice(0, -1).every(({ finished }) => finished === undefined)).toBe(true);
  });

  it('is quick the next time: a later load, even after a restart, makes no request and reports no progress', async () => {
    const project = generatedProject(FEATURES, 100);
    const w = world(project.pages, 100);
    const first = await w.tool().loadAll(configuration);
    const before = w.state.requests;
    const progress: Progress[] = [];

    const later = await w.tool().loadAll(configuration, { onProgress: (p) => progress.push(p) });

    expect(w.state.requests - before).toBe(0);
    expect(progress).toEqual([]);
    expect(later.facts).toEqual(first.facts);
  });

  it('is quick when nothing changed: a refresh makes no read of the project', async () => {
    const project = generatedProject(FEATURES, 100);
    const w = world(project.pages, 100);
    const stores = w.tool();
    await stores.loadAll(configuration);
    const before = w.state.requests;

    const refreshed = await stores.refresh(configuration);

    expect(refreshed.changed).toBe(false);
    expect(w.state.requests - before).toBe(0);
  });
});
