import type { SpecStore } from '../conventions/index.js';
import { refusal } from './failures.js';
import {
  API,
  allOf,
  githubGetter,
  githubHeaders,
  githubToken,
  whyNotWritten,
} from './github-http.js';
import type { HttpFetch } from './recording.js';

export { API, allOf, githubToken };

/** What the stores that talk to GitHub about Specs need of the machine they run on. */
export interface GitHubOptions {
  /** The `fetch` to ask GitHub with. */
  fetch: HttpFetch;
  /** The environment variables, with the personal access token of GitHub when there is no login. */
  environment: Record<string, string | undefined>;
  /** The token of the GitHub command-line login of the person, or nothing when there is none. */
  loginToken: () => Promise<string | undefined>;
  /** How many items one answer of GitHub holds. Without it, 100. */
  pageSize?: number;
}

/** The reason a read failed, in words that say what to do: the caller returns it as `unavailable`. */
export class Refused extends Error {}

export const NO_CREDENTIAL =
  'No GitHub credential: you are not signed in with the GitHub command-line tool and GH_TOKEN is not set. Run "gh auth login", or set GH_TOKEN (or GITHUB_TOKEN) to a personal access token that can read the repository, outside the repository of the project.';

const FEATURE_FILE = /^([a-z][a-z0-9-]{0,39})(?:\.md|\/spec\.md)$/;

/** Asks GitHub for something that is read. Throws `Refused` with what to do when GitHub says no. */
export function githubGet(
  options: GitHubOptions,
  token: string,
  repository: string,
): <Answer>(path: string) => Promise<Answer> {
  return githubGetter(
    options.fetch,
    token,
    `${API}/repos/${repository}`,
    (status) => new Refused(whyRefused(status, repository)),
  );
}

/** The Feature a path is the Spec of: `<folder>/<feature>.md` or `<folder>/<feature>/spec.md`. */
export function featureOfSpecPath(folder: string, path: string): string | undefined {
  const prefix = `${folder.replace(/\/+$/, '')}/`;
  return path.startsWith(prefix) ? FEATURE_FILE.exec(path.slice(prefix.length))?.[1] : undefined;
}

export interface Pull {
  number: number;
  title?: string;
  html_url?: string;
  created_at?: string;
  merged_at?: string | null;
  merge_commit_sha?: string | null;
  user?: { login?: string };
}

export interface Review {
  user?: { login?: string };
  state?: string;
  submitted_at?: string;
}

/** The pull requests of a state that change the Spec of a Feature, newest first, with those Features. */
export async function pullsChangingSpecs(
  get: <Answer>(path: string) => Promise<Answer>,
  folder: string,
  state: 'open' | 'closed',
  pageSize: number,
): Promise<{ pull: Pull; features: string[] }[]> {
  const found: { pull: Pull; features: string[] }[] = [];
  const pulls = await allOf<Pull>(get, `/pulls?state=${state}`, pageSize);
  for (const pull of pulls) {
    if (state === 'closed' && !pull.merged_at) continue;
    const files = await allOf<{ filename?: string; status?: string }>(
      get,
      `/pulls/${pull.number}/files`,
      pageSize,
    );
    const features = files
      .filter(({ status }) => status !== 'removed')
      .map(({ filename }) => featureOfSpecPath(folder, filename ?? ''))
      .filter((feature): feature is string => feature !== undefined);
    if (features.length > 0) found.push({ pull, features: [...new Set(features)] });
  }
  return found;
}

export function whyRefused(status: number, repository: string): string {
  return refusal('GitHub', status, { kind: 'repository', key: repository }).unavailable;
}

/** What the dashboard asks of the store: approve the Spec of a Feature, or ask for changes with a comment. */
export type SpecReview =
  | { feature: string; verdict: 'approve' }
  | { feature: string; verdict: 'request-changes'; comment: string };

/** The result of a review: the link to it, or why nothing was sent. Nothing is left half done. */
export type SpecReviewResult = { ok: true; link: string } | { ok: false; reason: string };

/**
 * Sends the review as the person who signed in: an approving review for Approve, a review that
 * requests changes, with the comment, for Request changes. The review goes to the newest open
 * pull request that changes the Spec of the Feature. Merging stays with the developer, and no
 * other request is made.
 */
export async function reviewSpecPullRequest(
  options: GitHubOptions,
  specStore: SpecStore | undefined,
  repository: string | undefined,
  review: SpecReview,
): Promise<SpecReviewResult> {
  if (specStore?.kind !== 'repository-files' || repository === undefined) {
    return {
      ok: false,
      reason:
        'The Spec store of this Project configuration is not "repository-files" or it names no code repository, so no pull request can be reviewed.',
    };
  }
  if (review.verdict === 'request-changes' && review.comment.trim() === '') {
    return {
      ok: false,
      reason:
        'Request changes needs a comment that tells the author what to fix. Write the comment and send it again.',
    };
  }
  const token = await githubToken(options);
  if (token === undefined) return { ok: false, reason: NO_CREDENTIAL };

  try {
    const get = githubGet(options, token, repository);
    const open = await pullsChangingSpecs(get, specStore.folder, 'open', options.pageSize ?? 100);
    const target = open
      .filter(({ features }) => features.includes(review.feature))
      .sort((a, b) => (b.pull.created_at ?? '').localeCompare(a.pull.created_at ?? ''))[0]?.pull;
    if (target === undefined) {
      return {
        ok: false,
        reason: `No open pull request changes the Spec of "${review.feature}" in ${specStore.folder}. Open one, then ${review.verdict === 'approve' ? 'approve' : 'request changes'} again.`,
      };
    }
    const body =
      review.verdict === 'approve'
        ? { event: 'APPROVE' }
        : { event: 'REQUEST_CHANGES', body: review.comment };
    const answer = await options.fetch(
      `${API}/repos/${repository}/pulls/${target.number}/reviews`,
      {
        method: 'POST',
        headers: { ...githubHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    if (answer.status !== 200)
      return {
        ok: false,
        reason: await whyNotWritten(answer, repository, {
          outcome: 'No review was sent and nothing was changed.',
          ability: 'review in this repository',
          needs: 'pull requests',
        }),
      };
    const sent = (await answer.json()) as { html_url?: string };
    return { ok: true, link: sent.html_url ?? target.html_url ?? '' };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.message };
    return {
      ok: false,
      reason:
        'GitHub could not be reached, so no review was sent. Check the network and send it again.',
    };
  }
}
