import type { ProjectConfiguration } from '../../conventions/index.js';
import {
  approveInJira,
  approveOnGitHubIssue,
  atlassianCredentials,
  requestChangesInJira,
  requestChangesOnGitHubIssue,
  reviewSpecPullRequest,
} from '../../stores/index.js';
import type { GitHubOptions } from '../../stores/spec-pull-requests.js';
import { approvalTarget, epicKeyOf } from './approval-plan.js';
import type { ApprovalSubject } from './approval-plan.js';

export type { ApprovalSubject };
import type { Reading } from './reading.js';
import type { SignIn } from './sign-ins.js';

/** What the writes need of the machine: the sign-ins of the person, so the stores record that person. */
export type StoreAccess = GitHubOptions;

/** What the Approve and Request changes operations answer to the page. */
export type ApprovalAnswer =
  | {
      ok: true;
      feature: string;
      subject: ApprovalSubject;
      verdict: 'approve' | 'request-changes';
      /** Where the store recorded it, as a phrase. */
      recordedIn: string;
      /** The name it was recorded under, when the sign-in says it. */
      as?: string;
      /** The link to the approval, the review or the comment, when the store gave one. */
      link?: string;
    }
  | {
      ok: false;
      /** 400 the request is wrong, 404 no such Feature, 409 the store refused, 503 the project could not be read. */
      status: 400 | 404 | 409 | 503;
      /** The reason in words that say what to do. For a refusal, the store's own. */
      reason: string;
    };

interface Deps {
  reading: Pick<Reading, 'snapshot'>;
  access: StoreAccess;
  signIns: () => Promise<SignIn[]>;
}

type Request =
  | { feature: string; subject: ApprovalSubject; verdict: 'approve' }
  | { feature: string; subject: 'spec'; verdict: 'request-changes'; comment: string };

/** The Approve operation: records the approval of a Spec or of a breakdown through `stores`. */
export function approveOperation(
  deps: Deps,
  input: { feature: string; subject: ApprovalSubject },
): Promise<ApprovalAnswer> {
  return act(deps, { ...input, verdict: 'approve' });
}

/** The Request changes operation: records the request for changes to a Spec, with its comment, through `stores`. */
export function requestChangesOperation(
  deps: Deps,
  input: { feature: string; comment: string },
): Promise<ApprovalAnswer> {
  return act(deps, { ...input, subject: 'spec', verdict: 'request-changes' });
}

async function act(deps: Deps, request: Request): Promise<ApprovalAnswer> {
  if (request.verdict === 'request-changes' && request.comment.trim() === '') {
    return {
      ok: false,
      status: 400,
      reason:
        'Request changes needs a comment that tells the author what to fix. Write the comment and send it again.',
    };
  }
  const answer = await deps.reading.snapshot();
  if ('unchanged' in answer || !answer.ok) {
    return {
      ok: false,
      status: 503,
      reason:
        'The project could not be read, so nothing was recorded. Refresh the page and try again.',
    };
  }
  const feature = answer.snapshot.features.find(({ name }) => name === request.feature);
  if (feature === undefined) {
    return {
      ok: false,
      status: 404,
      reason: `The project has no Feature named ${request.feature}.`,
    };
  }
  const { configuration } = answer;
  const target = approvalTarget(configuration, feature, request.subject);
  if (target.kind === 'none') return { ok: false, status: 409, reason: target.reason };

  const done = await send(deps.access, configuration, feature.link, request, target.kind);
  if (!done.ok) return { ok: false, status: 409, reason: done.reason };
  const signIn = (await deps.signIns().catch(() => [])).find(
    ({ system }) => system === target.system,
  );
  return {
    ok: true,
    feature: request.feature,
    subject: request.subject,
    verdict: request.verdict,
    recordedIn: target.place,
    ...(signIn?.identity === undefined ? {} : { as: signIn.identity }),
    ...(done.link === undefined ? {} : { link: done.link }),
  };
}

type Sent = { ok: true; link?: string } | { ok: false; reason: string };

async function send(
  access: StoreAccess,
  configuration: ProjectConfiguration,
  featureLink: string,
  request: Request,
  kind: 'pull-request' | 'jira' | 'github-issue',
): Promise<Sent> {
  const { tracker } = configuration;
  if (kind === 'pull-request') {
    return reviewSpecPullRequest(
      access,
      configuration.specStore,
      configuration.code?.repository,
      request.verdict === 'approve'
        ? { feature: request.feature, verdict: 'approve' }
        : { feature: request.feature, verdict: 'request-changes', comment: request.comment },
    );
  }
  if (kind === 'github-issue' && tracker?.kind === 'github-issues') {
    return request.verdict === 'approve'
      ? approveOnGitHubIssue(access, tracker.repository, {
          feature: request.feature,
          approve: request.subject,
        })
      : requestChangesOnGitHubIssue(access, tracker.repository, {
          feature: request.feature,
          comment: request.comment,
        });
  }
  if (kind === 'jira' && tracker?.kind === 'jira') {
    const epic = epicKeyOf(featureLink);
    if (epic === undefined) {
      return {
        ok: false,
        reason: `The record of ${request.feature} (${featureLink}) is not a Jira Epic link, so the Epic to move is unknown. Nothing was recorded.`,
      };
    }
    if (tracker.epicStatuses === undefined) {
      return {
        ok: false,
        reason:
          'The Project configuration does not name the Epic statuses that carry the approvals. Add "epicStatuses" under "tracker" in docs/agents/issue-tracker.md. Nothing was recorded.',
      };
    }
    const credentials = atlassianCredentials(access.environment);
    if (!credentials.ok) return { ok: false, reason: credentials.reason };
    const input = {
      fetch: access.fetch,
      credentials,
      site: tracker.site,
      epic,
      statuses: tracker.epicStatuses,
    };
    return request.verdict === 'approve'
      ? approveInJira({ ...input, approve: request.subject })
      : requestChangesInJira({ ...input, comment: request.comment });
  }
  return { ok: false, reason: 'No approval action fits the Project configuration.' };
}
