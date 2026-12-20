import { atlassianRequest } from './atlassian-credentials.js';
import type { AtlassianCredentials } from './atlassian-credentials.js';
import type { HttpFetch } from './recording.js';

/** What moving an issue along its workflow needs. The writes are made with the credentials of the person. */
export interface JiraMoveInput {
  fetch: HttpFetch;
  credentials: Extract<AtlassianCredentials, { ok: true }>;
  site: string;
  /** The key of the issue, such as `AF-23`. */
  issue: string;
  /** The names of the statuses the issue passes on its way, earliest first. The target is one of them. */
  ladder: readonly string[];
  /** The name of the status the issue is moved to. */
  target: string;
}

/** What came of the move: the statuses the issue went through, or the reason it stayed where it was. */
export type JiraMoveResult =
  | { ok: true; from: string; moved: string[] }
  | { ok: false; reason: string; moved: string[] };

interface Transition {
  id: string;
  to?: { name?: string };
}

/**
 * Moves an issue forward to the target status, one status of the ladder at a time, so that Jira
 * records each step. It never moves an issue back: an issue that stands at the target or past it is
 * left where it is.
 */
export async function moveForwardInJira(input: JiraMoveInput): Promise<JiraMoveResult> {
  const { ladder, target, issue } = input;
  const targetAt = ladder.indexOf(target);
  if (targetAt < 0) {
    return {
      ok: false,
      reason: `"${target}" is not on the way that ${issue} is moved along.`,
      moved: [],
    };
  }
  const moved: string[] = [];
  let from: string | undefined;
  try {
    for (let step = 0; step <= ladder.length; step++) {
      const current = await statusOf(input);
      if (typeof current !== 'string') return { ok: false, reason: current.reason, moved };
      from ??= current;
      const at = ladder.indexOf(current);
      if (at >= targetAt) return { ok: true, from, moved };
      const listing = await get(
        input,
        `/rest/api/3/issue/${encodeURIComponent(issue)}/transitions`,
      );
      if (listing.status !== 200)
        return { ok: false, reason: refused(listing.status, issue), moved };
      const { transitions = [] } = (await listing.json()) as { transitions?: Transition[] };
      const next = transitions
        .flatMap((transition) => {
          const rung = ladder.indexOf(transition.to?.name ?? '');
          return rung > at && rung <= targetAt ? [{ transition, rung }] : [];
        })
        .sort((a, b) => a.rung - b.rung)[0];
      if (next === undefined) {
        return {
          ok: false,
          reason: `${issue} is "${current}" and Jira offers no move from there towards "${target}". Move it in Jira.`,
          moved,
        };
      }
      const { url, headers } = request(
        input,
        `/rest/api/3/issue/${encodeURIComponent(issue)}/transitions`,
      );
      const written = await input.fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ transition: { id: next.transition.id } }),
      });
      if (written.status < 200 || written.status >= 300) {
        return { ok: false, reason: refused(written.status, issue), moved };
      }
      moved.push(ladder[next.rung] ?? '');
    }
    return { ok: false, reason: `${issue} did not reach "${target}".`, moved };
  } catch {
    return {
      ok: false,
      reason: `Jira could not be reached at ${input.site}. Check the network and run the sync again.`,
      moved,
    };
  }
}

function request(input: JiraMoveInput, path: string) {
  return atlassianRequest(input.credentials, input.site, path);
}

async function get(input: JiraMoveInput, path: string) {
  const { url, headers } = request(input, path);
  return input.fetch(url, { method: 'GET', headers });
}

async function statusOf(input: JiraMoveInput): Promise<string | { reason: string }> {
  const answer = await get(
    input,
    `/rest/api/3/issue/${encodeURIComponent(input.issue)}?fields=status`,
  );
  if (answer.status !== 200) return { reason: refused(answer.status, input.issue) };
  const body = (await answer.json()) as { fields?: { status?: { name?: string } } };
  const name = body.fields?.status?.name;
  return name === undefined ? { reason: `Jira did not say what status ${input.issue} has.` } : name;
}

function refused(status: number, issue: string): string {
  if (status === 401)
    return 'Jira did not accept the credentials. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN.';
  if (status === 403) return `The account may not move ${issue} in Jira.`;
  if (status === 404) return `Jira does not show ${issue} to this account.`;
  return `Jira refused to move ${issue} (status ${status}).`;
}
