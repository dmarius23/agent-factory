import { useCallback, useEffect, useRef, useState } from 'react';
import type { SnapshotAnswer, SourceStatus } from '../operations/snapshot.js';
import type { PageApi } from './client.js';

/** What the frame needs to draw. `answer` keeps the same identity until the snapshot changed. */
export type Project =
  | { state: 'loading' }
  | { state: 'failed'; message: string }
  | {
      state: 'read';
      answer: SnapshotAnswer;
      /** Changes with every reading, so that the freshness is drawn without drawing the views again. */
      readAt: string;
      sources: SourceStatus[];
      /** Set when the last asking failed: the page keeps what it has and says so. */
      stale?: string;
      refreshing: boolean;
    };

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Asks the local program for the snapshot on the interval the answer gives, draws again only when
 * its mark changed, stops asking while the tab is hidden, and refreshes at once when told to.
 */
export function useProject(api: PageApi): { project: Project; refreshNow: () => void } {
  const [project, setProject] = useState<Project>({ state: 'loading' });
  const [hidden, setHidden] = useState(() => document.hidden);
  const mark = useRef<string | undefined>(undefined);
  const current = useRef(true);

  const take = useCallback((reply: Awaited<ReturnType<PageApi['snapshot']>>) => {
    if (!current.current) return;
    if ('unchanged' in reply) {
      setProject((before) =>
        before.state === 'read'
          ? { ...before, readAt: reply.readAt, sources: reply.sources, refreshing: false }
          : before,
      );
      return;
    }
    mark.current = reply.mark;
    setProject({
      state: 'read',
      answer: reply,
      readAt: reply.readAt,
      sources: reply.ok ? reply.sources : [],
      refreshing: false,
    });
  }, []);

  const fail = useCallback((error: unknown) => {
    if (!current.current) return;
    setProject((before) =>
      before.state === 'read'
        ? { ...before, stale: messageOf(error), refreshing: false }
        : { state: 'failed', message: messageOf(error) },
    );
  }, []);

  const ask = useCallback(() => api.snapshot(mark.current).then(take, fail), [api, take, fail]);

  const refreshNow = useCallback(() => {
    setProject((before) => (before.state === 'read' ? { ...before, refreshing: true } : before));
    void api.refresh().then(take, fail);
  }, [api, take, fail]);

  // The first asking, and the asking on the interval while the tab is shown.
  const seconds = project.state === 'read' ? project.answer.refreshIntervalSeconds : undefined;
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  useEffect(() => {
    if (!hidden) void ask();
  }, [ask, hidden]);
  useEffect(() => {
    if (hidden || seconds === undefined) return;
    const timer = setInterval(() => void ask(), seconds * 1000);
    return () => clearInterval(timer);
  }, [ask, hidden, seconds]);

  // The page tells the local program when the tab is hidden or shown.
  useEffect(() => {
    const changed = () => {
      setHidden(document.hidden);
      void api.visibility(!document.hidden).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, [api]);

  return { project, refreshNow };
}
