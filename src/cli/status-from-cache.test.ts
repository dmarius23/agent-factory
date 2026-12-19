import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  cacheSources,
  createStoreCache,
  registerJiraSource,
  replayFetch,
} from '../stores/index.js';
import type { HttpFetch, Probe, Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const recording = JSON.parse(
  readFileSync(new URL('../stores/recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };

/** A probe that says nothing changed, and counts how often it was asked. */
const unchanged = (asked: string[]): Probe => ({
  mark: async () => 'm1',
  changed: async () => (asked.push('changed'), false),
});

async function status() {
  let held: string | undefined;
  const cache = createStoreCache(
    { read: () => held, write: (text) => void (held = text) },
    '1.0.0',
  );
  const replay = replayFetch(recording);
  const requests: string[] = [];
  const fetch: HttpFetch = async (url, init) => (requests.push(url), replay(url, init));
  const asked: string[] = [];
  const run = async (): Promise<string[]> => {
    const sources = createSourceRegistry();
    registerJiraSource(sources, { fetch, environment, pageSize: 5 });
    sources.register('spec-store', 'confluence', () => ({ facts: {} }));
    sources.register('code', 'github', () => ({ facts: {} }));
    cacheSources(sources, { cache, probes: { 'tracker:jira': unchanged(asked) } });
    const printed: string[] = [];
    await runAsync(
      ['status'],
      { print: (line) => printed.push(line), printError: () => undefined },
      { readFile, sources },
    );
    return printed;
  };
  return { run, requests, asked };
}

describe('agent-factory status with a cache', () => {
  it('prints the same Features the second time, without reading Jira again', async () => {
    const { run, requests, asked } = await status();
    const first = await run();
    const readOnce = requests.length;

    const second = await run();

    expect(second).toEqual(first);
    expect(requests.length).toBe(readOnce);
    expect(asked).toEqual(['changed']);
  });
});
