import type { SpecAnswer } from '../operations/spec.js';
import type { SessionAnswer } from '../operations/session.js';
import type { SnapshotAnswer, UnchangedAnswer } from '../operations/snapshot.js';

/** The operations of the local program as the page calls them. The page calls nothing else. */
export interface PageApi {
  /** The Snapshot operation. With the mark the page has, the answer says when nothing changed. */
  snapshot: (since?: string) => Promise<SnapshotAnswer | UnchangedAnswer>;
  /** The Refresh now operation. */
  refresh: () => Promise<SnapshotAnswer>;
  /** The Session operation. */
  session: () => Promise<SessionAnswer>;
  /** The Spec of a Feature operation: the Spec as a document, cleaned and ready to show. */
  spec: (name: string) => Promise<SpecAnswer>;
  /** Tells the local program whether the tab is shown, so that it refreshes only while it is. */
  visibility: (visible: boolean) => Promise<void>;
}

/**
 * The operations over HTTP. The secret comes from the address the command printed and goes with
 * every request.
 */
export function pageApi(
  location: Pick<Location, 'search'>,
  fetchFrom: typeof fetch = (...args) => fetch(...args),
): PageApi {
  const secret = new URLSearchParams(location.search).get('secret') ?? '';
  const call = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const response = await fetchFrom(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${secret}` },
    });
    if (response.status === 401) {
      throw new Error('The secret is missing or wrong. Open the address that the command printed.');
    }
    // A 503 still carries the lines that say what is wrong.
    if (!response.ok && response.status !== 503) {
      throw new Error(`The local program answered ${response.status}.`);
    }
    return response;
  };
  return {
    snapshot: async (since) =>
      (await (
        await call(
          since === undefined
            ? '/api/snapshot'
            : `/api/snapshot?since=${encodeURIComponent(since)}`,
        )
      ).json()) as SnapshotAnswer | UnchangedAnswer,
    refresh: async () =>
      (await (await call('/api/refresh', { method: 'POST' })).json()) as SnapshotAnswer,
    session: async () => (await (await call('/api/session')).json()) as SessionAnswer,
    spec: async (name) =>
      (await (await call(`/api/spec/${encodeURIComponent(name)}`)).json()) as SpecAnswer,
    visibility: async (visible) => {
      await call('/api/visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible }),
      });
    },
  };
}
