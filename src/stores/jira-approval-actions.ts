import type { EpicStatusNames } from '../conventions/index.js';
import { atlassianRequest } from './atlassian-credentials.js';
import type { AtlassianCredentials } from './atlassian-credentials.js';
import type { HttpAnswer, HttpFetch } from './recording.js';

/** What every approval action needs. The writes are made with the credentials of the person. */
export interface JiraActionInput {
  fetch: HttpFetch;
  /** The credentials of the person who acts, so that Jira records that person. */
  credentials: Extract<AtlassianCredentials, { ok: true }>;
  site: string;
  /** The key of the Epic of the Feature, such as `AF-22`. */
  epic: string;
  /** The names of the Epic statuses that carry the approvals. */
  statuses: EpicStatusNames;
}

/** The result of an action: done, or the reason in words that say what to do. Nothing else changed. */
export type JiraActionResult = { ok: true } | { ok: false; reason: string };

interface Transition {
  id: string;
  to?: { name?: string };
}

const DEFAULT_SPEC_IN_PROGRESS = 'Spec in progress';

/**
 * Approves a Spec or a Ticket breakdown: applies the transition of the Epic that leads to the
 * configured status. Made with the credentials of the person, so Jira records that person.
 */
export function approveInJira(
  input: JiraActionInput & { approve: 'spec' | 'breakdown' },
): Promise<JiraActionResult> {
  const target =
    input.approve === 'spec' ? input.statuses.specApproved : input.statuses.breakdownApproved;
  return transitionEpic(input, target, undefined);
}

/**
 * Requests changes: applies the transition of the Epic back to Spec in progress and adds the
 * comment to the Epic, in the same request, so that a refusal leaves neither of them.
 */
export function requestChangesInJira(
  input: JiraActionInput & {
    comment: string;
    /** The name of the status Spec in progress, when the project calls it otherwise. */
    specInProgress?: string;
  },
): Promise<JiraActionResult> {
  const paragraphs = input.comment
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (paragraphs.length === 0) {
    return Promise.resolve({
      ok: false,
      reason: 'Write a comment that says what to change: the author reads it in Jira.',
    });
  }
  const body = {
    type: 'doc',
    version: 1,
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
  return transitionEpic(input, input.specInProgress ?? DEFAULT_SPEC_IN_PROGRESS, {
    comment: [{ add: { body } }],
  });
}

async function transitionEpic(
  input: JiraActionInput,
  target: string,
  update: unknown,
): Promise<JiraActionResult> {
  const path = `/rest/api/3/issue/${encodeURIComponent(input.epic)}/transitions`;
  const { url, headers } = atlassianRequest(input.credentials, input.site, path);
  try {
    // A conflict is tried once more from the start, because the Epic may have moved meanwhile.
    for (let attempt = 1; ; attempt++) {
      const listing = await input.fetch(url, { method: 'GET', headers });
      if (listing.status !== 200) return refused(listing, input);
      const { transitions = [] } = (await listing.json()) as { transitions?: Transition[] };
      const transition = transitions.find(({ to }) => to?.name === target);
      if (transition === undefined) {
        return {
          ok: false,
          reason: `${input.epic} cannot move to "${target}" from where it is now. Check the Epic status in Jira, and the "epicStatuses" under "tracker" in docs/agents/issue-tracker.md.`,
        };
      }
      const written = await input.fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          transition: { id: transition.id },
          ...(update === undefined ? {} : { update }),
        }),
      });
      if (written.status >= 200 && written.status < 300) return { ok: true };
      if (written.status !== 409) return refused(written, input);
      if (attempt === 2) {
        return {
          ok: false,
          reason: `Jira reported a conflict twice: somebody else changed ${input.epic} at the same moment. Refresh the board and look at the Epic before you try again.`,
        };
      }
    }
  } catch {
    return {
      ok: false,
      reason: `Jira could not be reached at ${input.site}. Check the network, then act again: nothing was changed that you can see.`,
    };
  }
}

async function refused(answer: HttpAnswer, input: JiraActionInput): Promise<JiraActionResult> {
  if (answer.status === 401) {
    return {
      ok: false,
      reason:
        'Jira rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.',
    };
  }
  if (answer.status === 404) {
    return {
      ok: false,
      reason: `Jira has no issue "${input.epic}" on ${input.site}. Check the key of the Epic and the "site" under "tracker" in docs/agents/issue-tracker.md.`,
    };
  }
  const reasons = await reasonsOf(answer);
  return {
    ok: false,
    reason:
      reasons.length > 0
        ? `Jira refused: ${reasons.join(' ')}`
        : `Jira refused (${answer.status}) and gave no reason. Ask the Jira administrator who may approve.`,
  };
}

/** The reasons Jira gives in the body of a refusal, in `errorMessages` and in `errors`. */
async function reasonsOf(answer: HttpAnswer): Promise<string[]> {
  try {
    const body = (await answer.json()) as {
      errorMessages?: unknown;
      errors?: unknown;
    } | null;
    const messages = Array.isArray(body?.errorMessages) ? body.errorMessages : [];
    const fields =
      typeof body?.errors === 'object' && body.errors !== null ? Object.values(body.errors) : [];
    return [...messages, ...fields].filter((m): m is string => typeof m === 'string' && m !== '');
  } catch {
    return [];
  }
}
