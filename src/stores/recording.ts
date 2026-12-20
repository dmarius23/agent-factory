/**
 * Recordings: saved answers of a real system, which a fake `fetch` replays in tests, so that no
 * test calls a real system. A recording keeps no header of any request, so it holds no credential,
 * and it is cleaned of emails, account IDs and tokens before it is kept.
 */

/** What a store needs of `fetch`. The `fetch` of Node.js fits. */
export type HttpFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<HttpAnswer>;

/** What a store reads of an answer. */
export interface HttpAnswer {
  status: number;
  json: () => Promise<unknown>;
  /** The headers of the answer, when the caller needs one, such as the `ETag` of a conditional request. The `Headers` of `fetch` fit. */
  headers?: { get: (name: string) => string | null };
}

/** One request and the answer the system gave. */
export interface Exchange {
  request: {
    method: string;
    /** The path with its query, from `/rest/` on: the address of the site or of the gateway is left out. */
    path: string;
    /** The JSON body of the request. Left out when it has none. */
    body?: unknown;
  };
  response: { status: number; body: unknown; headers?: Record<string, string> };
}

/** The file of a recording. */
export interface Recording {
  _recording: {
    /** The system and the documentation the answers follow. */
    source: string;
    /** Whether a person wrote the answers by hand, in the shape the vendor documents, instead of taking them from the system. */
    handWritten: boolean;
    /** The day the answers were taken from the system (`YYYY-MM-DD`). Left out of a hand-written recording. */
    recordedOn?: string;
    /** How to replace the answers by real ones. */
    howToRecord: string;
  };
  exchanges: Exchange[];
}

const GATEWAY_PREFIX = /^\/ex\/(?:jira|confluence)\/[^/]+/;

/** The path of an address with its query, and without the gateway prefix of Atlassian. */
function pathOf(url: string): string {
  const { pathname, search } = new URL(url);
  return pathname.replace(GATEWAY_PREFIX, '') + search;
}

/** The JSON of a value with its keys in order, so that two bodies are the same whatever order they were written in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === 'object' && inner !== null && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );
}

function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

/** A `fetch` that answers from a recording. A request that was not recorded fails, naming its method and path only. */
export function replayFetch(recording: Recording): HttpFetch {
  return async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const path = pathOf(url);
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as unknown);
    const found = recording.exchanges.find(
      ({ request }) =>
        request.method === method &&
        request.path === path &&
        (request.body === undefined || sameJson(request.body, body)),
    );
    if (found === undefined) throw new Error(`No recorded answer for ${method} ${path}.`);
    const headers = found.response.headers ?? {};
    return {
      status: found.response.status,
      json: async () => found.response.body,
      headers: {
        get: (name) =>
          Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ??
          null,
      },
    };
  };
}

/** Wraps a real `fetch` and keeps each exchange, without any header. Clean what it kept with `cleanRecording`. */
export function recordingFetch(real: HttpFetch): { fetch: HttpFetch; exchanges: () => Exchange[] } {
  const exchanges: Exchange[] = [];
  return {
    exchanges: () => [...exchanges],
    fetch: async (url, init = {}) => {
      const answer = await real(url, init);
      const body = await answer.json();
      exchanges.push({
        request: {
          method: init.method ?? 'GET',
          path: pathOf(url),
          ...(init.body === undefined ? {} : { body: JSON.parse(init.body) as unknown }),
        },
        response: { status: answer.status, body },
      });
      return {
        status: answer.status,
        json: async () => body,
        ...(answer.headers === undefined ? {} : { headers: answer.headers }),
      };
    },
  };
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const ACCOUNT_ID = /\b\d{5,6}:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g;
const TOKEN = /\b(?:ATATT|ATCTT|ghp_|gho_|github_pat_)[A-Za-z0-9_\-=+/]+/g;
const CLOUD_ID = /(\/ex\/(?:jira|confluence)\/)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const DROPPED_KEYS = new Set(['avatarUrls', 'avatar_url', 'gravatar_id']);

/**
 * A copy of the recording without emails, account IDs, tokens and the cloud ID of the site, and
 * without avatars. The same email or account gets the same replacement everywhere in it.
 */
export function cleanRecording(recording: Recording): Recording {
  const emails = new Map<string, string>();
  const accounts = new Map<string, string>();
  const stable = (map: Map<string, string>, value: string, make: (n: number) => string): string => {
    const known = map.get(value);
    if (known !== undefined) return known;
    const made = make(map.size + 1);
    map.set(value, made);
    return made;
  };
  const account = (value: string): string => stable(accounts, value, (n) => `account-${n}`);
  const cleanString = (text: string): string =>
    text
      .replace(TOKEN, '[token]')
      .replace(CLOUD_ID, '$1CLOUD_ID')
      .replace(EMAIL, (email) => stable(emails, email, (n) => `user-${n}@example.com`))
      .replace(ACCOUNT_ID, account);
  const clean = (value: unknown, key?: string): unknown => {
    if (typeof value === 'string') return key === 'accountId' ? account(value) : cleanString(value);
    if (Array.isArray(value)) return value.map((item) => clean(item));
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value)
          .filter(([name]) => !DROPPED_KEYS.has(name))
          .map(([name, inner]) => [name, clean(inner, name)]),
      );
    }
    return value;
  };
  return clean(recording) as Recording;
}
