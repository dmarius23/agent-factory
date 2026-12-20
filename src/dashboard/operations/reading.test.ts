import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inventProject, sampleProject } from '../../core/index.js';
import type { ProjectRead } from '../../cli/read-project.js';
import { createReading } from './reading.js';

const NOW = new Date('2026-12-01T10:00:00Z');

/** A reading of the sample project, with the facts of its stores as the stores gave them. */
function readOf(
  extra: Partial<Extract<ProjectRead, { ok: true }>> = {},
  configuration?: Extract<ProjectRead, { ok: true }>['configuration'],
): ProjectRead {
  const project = sampleProject();
  return {
    ok: true,
    ...project,
    configuration: configuration ?? project.configuration,
    warnings: [],
    configurationProblems: [],
    ...extra,
  };
}

function counting(next: () => ProjectRead = () => readOf()) {
  const reads: number[] = [];
  return {
    reads,
    read: () => {
      reads.push(Date.now());
      return Promise.resolve(next());
    },
  };
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe('the refresh of the local program', () => {
  it('reads the stores at once when it starts, then every 20 seconds', async () => {
    const { read, reads } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });

    reading.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(reads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reads).toHaveLength(3);
    reading.stop();
  });

  it('uses the interval of the Project configuration', async () => {
    const configuration = { ...sampleProject().configuration, refreshIntervalSeconds: 45 };
    const { read, reads } = counting(() => readOf({}, configuration));
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });

    reading.start();
    await vi.advanceTimersByTimeAsync(44_999);
    expect(reads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads).toHaveLength(2);
    reading.stop();
  });

  it('stops reading while the tab is hidden, and reads at once and goes on when it is shown', async () => {
    const { read, reads } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });
    reading.start();
    await vi.advanceTimersByTimeAsync(0);

    reading.setVisible(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(reads).toHaveLength(1);
    expect(reading.state()).toEqual({ visible: false, intervalSeconds: 20 });

    reading.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reads).toHaveLength(3);
    reading.stop();
  });

  it('reads the sources again at once when asked to refresh now', async () => {
    const { read, reads } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });
    await reading.snapshot();

    await reading.refreshNow();

    expect(reads).toHaveLength(2);
  });

  it('reads once for the first questions that come together', async () => {
    const { read, reads } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });

    await Promise.all([reading.snapshot(), reading.snapshot()]);

    expect(reads).toHaveLength(1);
  });
});

describe('the mark of the Snapshot operation', () => {
  it('says nothing changed when the page already has the mark of the snapshot', async () => {
    const { read } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });
    const first = await reading.snapshot();
    expect(first).toMatchObject({ ok: true });
    if (!('mark' in first)) throw new Error('no mark');

    await vi.advanceTimersByTimeAsync(5_000);
    await reading.refreshNow();
    const second = await reading.snapshot(first.mark);

    expect(second).toMatchObject({ unchanged: true, mark: first.mark });
    expect(second).toHaveProperty('readAt', '2026-12-01T10:00:05.000Z');
  });

  it('gives the whole snapshot with a new mark when the project changed', async () => {
    let project = readOf();
    const { read } = counting(() => project);
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });
    const first = await reading.snapshot();
    if (!('mark' in first)) throw new Error('no mark');

    project = readOf(
      inventProject().feature('billing', { title: 'Billing', spec: 'approved' }).build(),
    );
    await reading.refreshNow();
    const second = await reading.snapshot(first.mark);

    expect(second).toMatchObject({ ok: true });
    expect(second).not.toHaveProperty('unchanged');
    expect('mark' in second && second.mark).not.toBe(first.mark);
  });

  it('is the same when only the time of a reading changed', async () => {
    const { read } = counting();
    const reading = createReading({ read, version: '1', now: () => new Date(), sample: true });
    const first = await reading.snapshot();
    await vi.advanceTimersByTimeAsync(60_000);
    const second = await reading.refreshNow();

    expect('mark' in first && first.mark).toBe('mark' in second && second.mark);
  });
});

describe('a project that cannot be read', () => {
  it('is answered as not set up, with the skill to run, when the Project configuration is missing', async () => {
    const reading = createReading({
      read: () =>
        Promise.resolve({
          ok: false,
          lines: ['There is no Project configuration here.'],
          notSetUp: true,
        }),
      version: '1',
      now: () => new Date(),
      sample: true,
    });

    expect(await reading.snapshot()).toMatchObject({
      ok: false,
      notSetUp: { skill: '/setup-agent-factory' },
      lines: ['There is no Project configuration here.'],
      refreshIntervalSeconds: 20,
    });
  });

  it('is answered with the kind of its error and nothing of what the source said when reading throws', async () => {
    const reading = createReading({
      read: () => Promise.reject(new TypeError('token abc123 rejected')),
      version: '1',
      now: () => new Date(),
      sample: true,
    });

    const answer = await reading.snapshot();

    expect(answer).toMatchObject({ ok: false });
    expect(JSON.stringify(answer)).not.toContain('abc123');
  });
});
