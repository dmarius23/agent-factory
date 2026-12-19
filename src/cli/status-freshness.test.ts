import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { run } from './run.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';
import type { AsyncStoreSource, Limited } from './source-registry.js';

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const empty = { facts: {} };

function registry(tracker: { lastRead?: string; limited?: Limited } = {}) {
  const sources = createSourceRegistry();
  sources.register('tracker', 'jira', () => ({ facts: {}, ...tracker }));
  sources.register('spec-store', 'confluence', () => empty);
  sources.register('code', 'github', () => empty);
  return sources;
}

function statusOf(args: string[], sources: ReturnType<typeof registry>) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['status', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status says how old the facts are', () => {
  it('says on the standard error when a store was last read, and leaves the output as it was', () => {
    const plain = statusOf([], registry());
    const dated = statusOf([], registry({ lastRead: '2026-12-19T10:00:00Z' }));

    expect(dated.errors).toEqual(['Note: the Tracker was last read 2026-12-19T10:00:00Z.']);
    expect(dated.printed).toEqual(plain.printed);
    expect(dated.exitCode).toBe(0);
  });

  it.each([
    {
      limited: { ageSeconds: 45 },
      says: 'Note: the system of the Tracker limits requests, so the Tracker shows data that is 45 seconds old. Last read 2026-12-19T10:00:00Z.',
    },
    {
      limited: { ageSeconds: 600, retryAt: '2026-12-19T10:12:00Z' },
      says: 'Note: the system of the Tracker limits requests, so the Tracker shows data that is 10 minutes old. Last read 2026-12-19T10:00:00Z. It answers again from 2026-12-19T10:12:00Z.',
    },
  ])('says the age of the data of a limited store: $limited', ({ limited, says }) => {
    const { errors } = statusOf([], registry({ lastRead: '2026-12-19T10:00:00Z', limited }));

    expect(errors).toEqual([says]);
  });

  it('says nothing about a store that keeps no cache', () => {
    expect(statusOf([], registry()).errors).toEqual([]);
  });

  it('says nothing with --json, which prints only JSON', () => {
    const { errors } = statusOf(['--json'], registry({ lastRead: '2026-12-19T10:00:00Z' }));

    expect(errors).toEqual([]);
  });
});

describe('agent-factory status shows progress of a first load', () => {
  const readingInPages =
    (pages: number[]): AsyncStoreSource =>
    async (_, context) => {
      pages.forEach((loaded, index) =>
        context?.onProgress?.({
          store: 'tracker',
          loaded,
          ...(index === pages.length - 1 ? { finished: true as const } : {}),
        }),
      );
      return empty;
    };

  async function load(pages: number[]) {
    const sources = createSourceRegistry();
    sources.registerAsync('tracker', 'jira', readingInPages(pages));
    sources.register('spec-store', 'confluence', () => empty);
    sources.register('code', 'github', () => empty);
    const errors: string[] = [];
    await runAsync(
      ['status'],
      { print: () => undefined, printError: (line) => errors.push(line) },
      { readFile, sources },
    );
    return errors;
  }

  it('prints "Read N Tickets..." on the standard error while a load takes more than one page', async () => {
    expect(await load([100, 200, 250])).toEqual([
      'Read 100 Tickets...',
      'Read 200 Tickets...',
      'Read 250 Tickets.',
    ]);
  });

  it('prints nothing when the load fits in one page', async () => {
    expect(await load([40])).toEqual([]);
  });
});
