import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../core/index.js';
import type { ProjectRead } from '../../cli/read-project.js';
import type { ReadContext } from '../../cli/source-registry.js';
import { createReading } from './reading.js';
import { sessionOperation } from './session.js';

const readOfSample = (): ProjectRead => ({
  ok: true,
  ...sampleProject(),
  warnings: [],
  configurationProblems: [],
});

/** A project whose first reading takes as long as the test says, and reports how far it is. */
function slowFirstLoad() {
  let context: ReadContext = {};
  let finish: () => void = () => undefined;
  const reading = createReading({
    read: (given) => {
      context = given ?? {};
      return new Promise<ProjectRead>((resolve) => {
        finish = () => resolve(readOfSample());
      });
    },
    version: '1.2.3',
    now: () => new Date('2026-12-01T10:00:00Z'),
  });
  const session = () =>
    sessionOperation({ reading, version: '1.2.3', signIns: () => Promise.resolve([]) });
  /** Starts the first reading and waits until it asks the stores. */
  const start = async () => {
    reading.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return {
    start,
    reading,
    session,
    report: (p: Parameters<NonNullable<ReadContext['onProgress']>>[0]) => context.onProgress?.(p),
    finish: () => finish(),
  };
}

describe('the progress of a first load, in the Session operation', () => {
  it('answers at once while the first reading is going on, and says that it is reading', async () => {
    const { start, session } = slowFirstLoad();
    await start();

    expect(await session()).toMatchObject({ load: { state: 'reading', stores: [] } });
  });

  it('says how many records each store has read so far', async () => {
    const { start, session, report } = slowFirstLoad();
    await start();

    report({ store: 'tracker', loaded: 250 });
    report({ store: 'spec-store', loaded: 40 });
    report({ store: 'tracker', loaded: 500 });

    expect((await session()).load).toEqual({
      state: 'reading',
      stores: [
        { store: 'tracker', loaded: 500 },
        { store: 'spec-store', loaded: 40 },
      ],
    });
  });

  it('marks a store that has read everything', async () => {
    const { start, session, report } = slowFirstLoad();
    await start();

    report({ store: 'tracker', loaded: 900 });
    report({ store: 'tracker', loaded: 900, finished: true });

    expect((await session()).load).toEqual({
      state: 'reading',
      stores: [{ store: 'tracker', loaded: 900, finished: true }],
    });
  });

  it('says that the project is read when the first reading is done, with the state of each source', async () => {
    const { start, reading, session, report, finish } = slowFirstLoad();
    await start();
    report({ store: 'tracker', loaded: 900 });

    finish();
    await reading.snapshot();

    const answer = await session();
    expect(answer.load).toEqual({ state: 'read' });
    expect(answer.sources.length).toBeGreaterThan(0);
  });
});
