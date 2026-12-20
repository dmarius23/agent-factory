import type { ApprovalAnswer, ApprovalSubject } from '../operations/approval.js';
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
  /** The Approve operation: records the approval of a Spec or of a breakdown through the store. */
  approve: (feature: string, subject: ApprovalSubject) => Promise<ApprovalAnswer>;
  /** The Request changes operation: records the request for changes to a Spec, with its comment. */
  requestChanges: (feature: string, comment: string) => Promise<ApprovalAnswer>;
  /** Tells the local program whether the tab is shown, so that it refreshes only while it is. */
  visibility: (visible: boolean) => Promise<void>;
}

/**
 * The operations over HTTP. The secret comes from the address the command printed, is removed from
 * the address at once, and goes with every request.
 */
export function pageApi(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  fetchFrom: typeof fetch = (...args) => fetch(...args),
  history: Pick<History, 'replaceState'> = window.history,
): PageApi {
  const params = new URLSearchParams(location.search);
  // The secret is kept in memory and leaves the address, so that a copied link never carries it.
  const secret = params.get('secret') ?? '';
  if (params.has('secret')) {
    params.delete('secret');
    const rest = params.toString();
    history.replaceState(
      null,
      '',
      `${location.pathname}${rest === '' ? '' : `?${rest}`}${location.hash}`,
    );
  }
  const call = async (
    path: string,
    init: RequestInit = {},
    /** A write: 400, 404 and 409 carry the reason and are answers. */
    refusals = false,
  ): Promise<Response> => {
    const response = await fetchFrom(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${secret}` },
    });
    if (response.status === 401) {
      throw new Error('The secret is missing or wrong. Open the address that the command printed.');
    }
    // A 503 still carries the lines that say what is wrong.
    if (
      !response.ok &&
      response.status !== 503 &&
      !(refusals && [400, 404, 409].includes(response.status))
    ) {
      throw new Error(`The local program answered ${response.status}.`);
    }
    return response;
  };
  /** A write: a refusal of the store comes back as an answer with its reason, never as an error. */
  const write = async (path: string, body: unknown): Promise<ApprovalAnswer> => {
    const response = await call(
      path,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      true,
    );
    return (await response.json()) as ApprovalAnswer;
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
    approve: (feature, subject) => write('/api/approve', { feature, subject }),
    requestChanges: (feature, comment) => write('/api/request-changes', { feature, comment }),
    visibility: async (visible) => {
      await call('/api/visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible }),
      });
    },
  };
}
