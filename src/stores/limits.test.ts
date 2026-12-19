import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limitAwareFetch } from './limits.js';
import { replayFetch } from './recording.js';
import type { HttpAnswer, HttpFetch, Recording } from './recording.js';

const limited = replayFetch(
  JSON.parse(
    readFileSync(new URL('./recordings/jira-af-limited.json', import.meta.url), 'utf8'),
  ) as Recording,
);
const URL_OF_JIRA = 'https://example.atlassian.net/rest/api/3/search/jql';

const answer = (status: number, headers: Record<string, string> = {}): HttpAnswer => ({
  status,
  json: async () => ({ ok: status === 200 }),
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
});

/** A fetch that gives the answers in turn, and a clock that only the injected sleep moves. */
function world(answers: (() => Promise<HttpAnswer>)[]) {
  const state = { now: Date.parse('2026-12-19T10:00:00Z'), slept: [] as number[], calls: 0 };
  const fetch: HttpFetch = async () => answers[Math.min(state.calls++, answers.length - 1)]!();
  const sleep = async (ms: number) => {
    state.slept.push(ms);
    state.now += ms;
  };
  return { state, fetch, sleep, now: () => state.now };
}

describe('waiting as long as a system asks', () => {
  it('waits the seconds of Retry-After, asks again and returns the answer, not an error', async () => {
    const w = world([() => limited(URL_OF_JIRA, { method: 'POST' }), async () => answer(200)]);
    const { fetch } = limitAwareFetch(w.fetch, { sleep: w.sleep, now: w.now });

    const result = await fetch(URL_OF_JIRA, { method: 'POST' });

    expect(result.status).toBe(200);
    expect(w.state.slept).toEqual([30_000]);
    expect(w.state.calls).toBe(2);
  });

  it.each([
    ['Retry-After as a date', 429, { 'retry-after': 'Sat, 19 Dec 2026 10:00:45 GMT' }, 45_000],
    [
      'a GitHub limit that is spent, from the reset time',
      403,
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1797674460' },
      60_000,
    ],
    ['a GitHub secondary limit', 403, { 'retry-after': '12' }, 12_000],
  ])('understands %s', async (_name, status, headers, waited) => {
    const w = world([async () => answer(status, headers), async () => answer(200)]);
    const { fetch } = limitAwareFetch(w.fetch, { sleep: w.sleep, now: w.now });

    expect((await fetch(URL_OF_JIRA)).status).toBe(200);
    expect(w.state.slept).toEqual([waited]);
  });

  it('does not take a 403 without a limit for a limit', async () => {
    const w = world([async () => answer(403)]);
    const { fetch } = limitAwareFetch(w.fetch, { sleep: w.sleep, now: w.now });

    expect((await fetch(URL_OF_JIRA)).status).toBe(403);
    expect(w.state.slept).toEqual([]);
  });

  it('gives the limit answer back, without waiting, when the system asks for more than the longest wait', async () => {
    const w = world([async () => answer(429, { 'retry-after': '3600' })]);
    const { fetch } = limitAwareFetch(w.fetch, {
      sleep: w.sleep,
      now: w.now,
      longestWaitMs: 300_000,
    });

    expect((await fetch(URL_OF_JIRA)).status).toBe(429);
    expect(w.state.slept).toEqual([]);
  });

  it('gives the limit answer back after the fourth try', async () => {
    const w = world([async () => answer(429, { 'retry-after': '1' })]);
    const { fetch } = limitAwareFetch(w.fetch, { sleep: w.sleep, now: w.now });

    expect((await fetch(URL_OF_JIRA)).status).toBe(429);
    expect(w.state.calls).toBe(4);
    expect(w.state.slept).toEqual([1000, 1000, 1000]);
  });
});

describe('the watch', () => {
  it('says a system is limited until the end of the wait, and only that system', async () => {
    const seen: (number | undefined)[] = [];
    const w = world([async () => answer(429, { 'retry-after': '30' }), async () => answer(200)]);
    const { fetch, watch } = limitAwareFetch(w.fetch, {
      sleep: async (ms) => {
        seen.push(watch.limitedUntil('atlassian'), watch.limitedUntil('github'));
        await w.sleep(ms);
      },
      now: w.now,
    });
    const start = w.state.now;

    await fetch(URL_OF_JIRA);

    expect(seen).toEqual([start + 30_000, undefined]);
    expect(watch.limitedUntil('atlassian')).toBeUndefined();
  });

  it.each([
    ['https://example.atlassian.net/rest/api/3/search/jql', 'atlassian'],
    ['https://api.atlassian.com/ex/confluence/c1/wiki/rest/api/content/search', 'atlassian'],
    ['https://api.github.com/repos/acme/shop/pulls', 'github'],
  ])('names the system of %s', async (url, system) => {
    const w = world([async () => answer(429, { 'retry-after': '5' }), async () => answer(200)]);
    let until: number | undefined;
    const { fetch, watch } = limitAwareFetch(w.fetch, {
      sleep: async (ms) => {
        until = watch.limitedUntil(system);
        await w.sleep(ms);
      },
      now: w.now,
    });

    await fetch(url);

    expect(until).toBeDefined();
  });
});
