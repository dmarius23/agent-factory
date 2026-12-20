import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inventProject } from '../../core/index.js';
import type { InventedProject } from '../../core/index.js';
import type { ProjectRead } from '../../cli/read-project.js';
import type { FeedEntry } from './feed.js';
import { createReading } from './reading.js';
import type { SnapshotAnswer, UnchangedAnswer } from './snapshot.js';

const NOW = new Date('2026-12-01T10:00:00Z');

const readOf = (project: InventedProject): ProjectRead => ({
  ok: true,
  ...project,
  warnings: [],
  configurationProblems: [],
});

const payments = (spec: 'submitted' | 'approved') =>
  readOf(inventProject().feature('payments', { spec }).build());

/** A local program whose stores answer with the given reads, one after the other. */
function readingOf(...reads: ProjectRead[]) {
  let next = 0;
  return createReading({
    read: () => Promise.resolve(reads[Math.min(next++, reads.length - 1)] as ProjectRead),
    version: '1',
    now: () => new Date(),
  });
}

/** The feed of an answer that carries one. */
function feedOf(answer: SnapshotAnswer | UnchangedAnswer): FeedEntry[] {
  if (!('ok' in answer) || !answer.ok) throw new Error('The project was not read.');
  return answer.feed ?? [];
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe('the feed of the local program', () => {
  it('is empty after the first reading', async () => {
    const answer = await readingOf(payments('submitted')).snapshot();
    expect(feedOf(answer)).toEqual([]);
  });

  it('lists what changed between two readings, stamped with the time of the second', async () => {
    const reading = readingOf(payments('submitted'), payments('approved'));
    await reading.snapshot();
    vi.setSystemTime(new Date('2026-12-01T10:00:20Z'));

    const answer = await reading.refreshNow();

    expect(feedOf(answer)).toEqual([
      {
        kind: 'spec-approved',
        at: '2026-12-01T10:00:20.000Z',
        feature: 'payments',
        text: 'The Spec of payments was approved by Ana Pop',
      },
    ]);
  });

  it('keeps earlier entries, newest first, and adds none when nothing changed', async () => {
    const reading = readingOf(payments('submitted'), payments('approved'), payments('approved'));
    await reading.snapshot();
    await reading.refreshNow();
    const answer = await reading.refreshNow();

    expect(feedOf(answer).map(({ kind }) => kind)).toEqual(['spec-approved']);
  });

  it('is empty again in a new local program: it is kept in memory only', async () => {
    const first = readingOf(payments('submitted'), payments('approved'));
    await first.snapshot();
    await first.refreshNow();

    const restarted = readingOf(payments('approved'));
    const answer = await restarted.snapshot();
    expect(feedOf(answer)).toEqual([]);
  });

  it('keeps the feed when a reading fails, and does not diff against the failure', async () => {
    const failed: ProjectRead = { ok: false, lines: ['broken'] };
    const reading = readingOf(
      payments('submitted'),
      payments('approved'),
      failed,
      payments('approved'),
    );
    await reading.snapshot();
    await reading.refreshNow();
    await reading.refreshNow();
    const answer = await reading.refreshNow();
    expect(feedOf(answer).map(({ kind }) => kind)).toEqual(['spec-approved']);
  });
});
