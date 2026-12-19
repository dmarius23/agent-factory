import { DEFAULT_REFRESH_INTERVAL_SECONDS } from '../../conventions/index.js';
import type { ProjectRead } from '../../cli/read-project.js';
import { FEED_LIMIT, diffSnapshots } from './feed.js';
import type { FeedEntry } from './feed.js';
import { snapshotOperation } from './snapshot.js';
import type { SnapshotAnswer, SourceStatus, UnchangedAnswer } from './snapshot.js';

/** What the local program knows of its own refreshing, for the Session operation. */
export interface ReadingState {
  /** Whether the tab of the page is shown. While it is not, the local program does not refresh. */
  visible: boolean;
  intervalSeconds: number;
}

/**
 * The project as the local program holds it: the latest reading, refreshed from the stores on an
 * interval and at once when asked, and paused while the tab is hidden.
 */
export interface Reading {
  /** Reads at once, then on the interval. */
  start: () => void;
  stop: () => void;
  /**
   * The latest answer of the Snapshot operation; the first call waits for the first reading. When
   * the page sends the mark it already has and nothing changed, only what changes with time.
   */
  snapshot: (since?: string) => Promise<SnapshotAnswer | UnchangedAnswer>;
  /** The Refresh now operation: reads the sources again at once. */
  refreshNow: () => Promise<SnapshotAnswer>;
  /** Tells that the tab was hidden or shown. */
  setVisible: (visible: boolean) => void;
  state: () => ReadingState;
  /**
   * What the stores gave in the latest reading, with the text of every Spec: the Spec of a Feature
   * operation draws from it. The first call waits for the first reading.
   */
  projectRead: () => Promise<ProjectRead>;
  /** The state of each source in the latest answer. Empty before the first reading and for a project that could not be read. */
  sources: () => SourceStatus[];
}

export interface ReadingOptions {
  read: () => Promise<ProjectRead>;
  version: string;
  now: () => Date;
  /** Whether the project is the sample project. */
  sample?: boolean;
}

export function createReading(options: ReadingOptions): Reading {
  let latest: Promise<SnapshotAnswer> | undefined;
  let answer: SnapshotAnswer | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  /** The changes seen since the start, newest first. In memory only. */
  let feed: FeedEntry[] = [];
  /** The last snapshot that could be read, which the next one is compared with. */
  let previous: Extract<SnapshotAnswer, { ok: true }> | undefined;
  /** What the stores gave in the latest reading. */
  let lastRead: ProjectRead | undefined;
  let started = false;
  let visible = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const intervalSeconds = (): number =>
    answer?.refreshIntervalSeconds ?? DEFAULT_REFRESH_INTERVAL_SECONDS;

  /** One reading after another, so that a refresh asked for while one runs reads again after it. */
  const refresh = (): Promise<SnapshotAnswer> => {
    const reading = queue.then(async (): Promise<SnapshotAnswer> => {
      const made = await snapshotOperation({
        read: () =>
          options
            .read()
            .then((read) => (lastRead = read))
            .catch((thrown: unknown) => {
              // What a source said might hold a secret: only the kind of error is kept.
              const kind = thrown instanceof Error ? thrown.name : 'error';
              return {
                ok: false as const,
                lines: [
                  `The project could not be read (${kind}). Refresh again, and report it if it happens again.`,
                ],
              };
            }),
        version: options.version,
        now: options.now(),
        sample: options.sample ?? false,
      });
      if (!made.ok) {
        answer = made;
        return made;
      }
      if (previous !== undefined) {
        const changes = diffSnapshots(
          previous.snapshot,
          made.snapshot,
          options.now().toISOString(),
        );
        feed = [...changes.reverse(), ...feed].slice(0, FEED_LIMIT);
      }
      previous = made;
      answer = { ...made, feed };
      return answer;
    });
    queue = reading.catch(() => undefined);
    latest = reading;
    return reading;
  };

  const schedule = (): void => {
    clearTimeout(timer);
    if (!started || !visible) return;
    timer = setTimeout(() => {
      void refresh().finally(schedule);
    }, intervalSeconds() * 1000);
  };

  return {
    start: () => {
      if (started) return;
      started = true;
      void refresh().finally(schedule);
    },
    stop: () => {
      started = false;
      clearTimeout(timer);
    },
    snapshot: async (since) => {
      const current = await (latest ?? refresh());
      // A reading made while this one waited is newer: the page gets the newest.
      const newest = answer ?? current;
      if (since !== undefined && since === newest.mark) {
        return {
          unchanged: true,
          mark: newest.mark,
          readAt: newest.readAt,
          sources: newest.ok ? newest.sources : [],
        };
      }
      return newest;
    },
    refreshNow: () => refresh(),
    setVisible: (shown) => {
      if (shown === visible) return;
      visible = shown;
      if (!shown) {
        clearTimeout(timer);
        return;
      }
      // Back after a pause the facts may be old: read at once, then go on.
      if (started) void refresh().finally(schedule);
    },
    state: () => ({ visible, intervalSeconds: intervalSeconds() }),
    projectRead: async () => {
      await (latest ?? refresh()).catch(() => undefined);
      return lastRead ?? { ok: false, lines: ['The project could not be read yet.'] };
    },
    sources: () => (answer?.ok ? answer.sources : []),
  };
}
