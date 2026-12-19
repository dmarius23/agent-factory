import {
  featureIssues,
  featureNameOf,
  issuesGet,
  linkOf,
  whyNotRead,
} from './github-issues-store.js';
import type { GitHubIssue } from './github-issues-store.js';
import { BREAKDOWN_APPROVED, SPEC_APPROVED, SPEC_SUBMITTED } from './github-issue-approvals.js';
import type { HttpAnswer } from './recording.js';
import { API, NO_CREDENTIAL, githubToken, headers } from './spec-pull-requests.js';
import type { GitHubOptions } from './spec-pull-requests.js';

/** The result of an action: the link to the issue or the comment, or why nothing was done. */
export type GitHubActionResult = { ok: true; link: string } | { ok: false; reason: string };

/**
 * Approves a Spec or a Ticket breakdown: puts the label `spec-approved` or `breakdown-approved`
 * on the issue of the Feature. Made with the credentials of the person, so GitHub records that
 * person as the one who put the label on.
 */
export function approveOnGitHubIssue(
  options: GitHubOptions,
  repository: string,
  action: { feature: string; approve: 'spec' | 'breakdown' },
): Promise<GitHubActionResult> {
  return onIssueOf(options, repository, action.feature, async (issue, write) => {
    const label = action.approve === 'spec' ? SPEC_APPROVED : BREAKDOWN_APPROVED;
    const added = await write('POST', `/issues/${issue.number}/labels`, { labels: [label] });
    return added.status === 200
      ? { ok: true, link: linkOf(issue, repository) }
      : { ok: false, reason: await whyNotWritten(added) };
  });
}

/**
 * Requests changes: takes the label `spec-submitted` off the issue of the Feature and puts the
 * comment on the issue. When GitHub refuses the comment, the label is put back, so that a refusal
 * leaves nothing changed.
 */
export function requestChangesOnGitHubIssue(
  options: GitHubOptions,
  repository: string,
  action: { feature: string; comment: string },
): Promise<GitHubActionResult> {
  const comment = action.comment.trim();
  if (comment === '') {
    return Promise.resolve({
      ok: false,
      reason: 'Write a comment that says what to change: the author reads it on the issue.',
    });
  }
  return onIssueOf(options, repository, action.feature, async (issue, write) => {
    const taken = await write('DELETE', `/issues/${issue.number}/labels/${SPEC_SUBMITTED}`);
    if (taken.status !== 200) return { ok: false, reason: await whyNotWritten(taken) };
    const commented = await write('POST', `/issues/${issue.number}/comments`, { body: comment });
    if (commented.status === 201) {
      const sent = (await commented.json()) as { html_url?: string };
      return { ok: true, link: sent.html_url ?? linkOf(issue, repository) };
    }
    const reason = await whyNotWritten(commented);
    try {
      const restored = await write('POST', `/issues/${issue.number}/labels`, {
        labels: [SPEC_SUBMITTED],
      });
      if (restored.status === 200) return { ok: false, reason };
    } catch {
      // The label could not be put back: the reason below says so.
    }
    return {
      ok: false,
      reason: `${reason.replace(' Nothing was changed.', '')} The label ${SPEC_SUBMITTED} could not be put back: put it on ${linkOf(issue, repository)} again by hand.`,
    };
  });
}

type Write = (method: string, path: string, body?: unknown) => Promise<HttpAnswer>;

/** Finds the issue of the Feature, then runs the action on it with the person's own credentials. */
async function onIssueOf(
  options: GitHubOptions,
  repository: string,
  feature: string,
  act: (issue: GitHubIssue, write: Write) => Promise<GitHubActionResult>,
): Promise<GitHubActionResult> {
  const token = await githubToken(options);
  if (token === undefined) return { ok: false, reason: NO_CREDENTIAL };
  try {
    const issues = await featureIssues(
      issuesGet(options, token, repository),
      options.pageSize ?? 100,
    );
    const issue = issues.find((candidate) => featureNameOf(candidate) === feature);
    if (issue === undefined) {
      return {
        ok: false,
        reason: `No issue labelled "feature" opens with "Feature: ${feature}" in ${repository}. Create the issue of the Feature, or correct "repository" under "tracker" in docs/agents/issue-tracker.md.`,
      };
    }
    const write: Write = (method, path, body) =>
      options.fetch(`${API}/repos/${repository}${path}`, {
        method,
        headers: {
          ...headers(token),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return await act(issue, write);
  } catch (error) {
    const { unavailable } = whyNotRead(error);
    return {
      ok: false,
      reason: `${unavailable} Nothing was changed that you can see.`,
    };
  }
}

async function whyNotWritten(answer: HttpAnswer): Promise<string> {
  if (answer.status === 401) {
    return 'GitHub rejected the token, so nothing was changed. Run "gh auth login" again, or create a new personal access token in GH_TOKEN.';
  }
  let message = '';
  try {
    message = String(((await answer.json()) as { message?: string }).message ?? '');
  } catch {
    // The answer has no reason to give.
  }
  const reason = message === '' ? `GitHub answered ${answer.status}` : `GitHub said: ${message}`;
  const advice =
    answer.status === 403 || answer.status === 404
      ? ' Your account may not be allowed to change issues in this repository: a personal access token needs write access to issues.'
      : '';
  return `${reason}. Nothing was changed.${advice}`;
}
