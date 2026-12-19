import type {
  ApprovalFacts,
  BreakdownApprovalFacts,
  FeatureApprovalFacts,
  PersonFacts,
  SpecApprovalFacts,
} from '../core/index.js';
import { allOf } from './spec-pull-requests.js';
import { featureIssues, featureNameOf, linkOf, whyNotRead } from './github-issues-store.js';
import type { IssuesGet } from './github-issues-store.js';
import { versionAt } from './jira-approvals.js';
import type { PageVersion } from './jira-approvals.js';
import type { Unavailable } from './failures.js';

/** The labels on the issue of a Feature that carry the submission and the approvals. */
export const SPEC_SUBMITTED = 'spec-submitted';
export const SPEC_APPROVED = 'spec-approved';
export const BREAKDOWN_APPROVED = 'breakdown-approved';

/** What the approvals of the issues of a repository are read from. */
export interface GitHubApprovalsInput {
  get: IssuesGet;
  repository: string;
  pageSize: number;
  /** The ID of the Spec page of each Feature, by its short name. */
  specPages: ReadonlyMap<string, string>;
  /** The versions of a Spec page. */
  versionsOf: (pageId: string) => Promise<PageVersion[]>;
}

interface IssueEvent {
  event?: string;
  actor?: { login?: string } | null;
  created_at?: string;
  label?: { name?: string };
}

/** A label put on an issue: who put it there and when. */
interface Labelling {
  by: PersonFacts;
  at: string;
  time: number;
}

/**
 * The submission and the approvals of the Features of a repository, read from the labels on their
 * issues: who put each label on and when, from the events of the issue. A label that was taken off
 * again counts no more. A Spec approval carries the version of the Spec page that was current at
 * the moment the label was put on. Gives the reason instead when GitHub cannot be read.
 */
export async function approvalsFromGitHubLabels(
  input: GitHubApprovalsInput,
): Promise<{ approvals: ApprovalFacts } | Unavailable> {
  const features: FeatureApprovalFacts[] = [];
  try {
    for (const issue of await featureIssues(input.get, input.pageSize)) {
      const feature = featureNameOf(issue);
      if (feature === undefined) continue;
      const link = linkOf(issue, input.repository);
      const events = await allOf<IssueEvent>(
        input.get,
        `/issues/${issue.number}/events`,
        input.pageSize,
      );
      const on = labellingsOf(events);
      const submitted = on(SPEC_SUBMITTED).at(-1);
      const pageId = input.specPages.get(feature);
      const versions = pageId === undefined ? [] : await input.versionsOf(pageId);
      const specApprovals = on(SPEC_APPROVED).flatMap(({ by, at, time }): SpecApprovalFacts[] => {
        const version = versionAt(versions, time);
        return version === undefined ? [] : [{ by, at, version: String(version), link }];
      });
      const breakdownApprovals = on(BREAKDOWN_APPROVED).map(
        ({ by, at }): BreakdownApprovalFacts => ({ by, at, link }),
      );
      if (
        submitted === undefined &&
        specApprovals.length === 0 &&
        breakdownApprovals.length === 0
      ) {
        continue;
      }
      features.push({
        feature,
        ...(submitted === undefined ? {} : { specSubmitted: { at: submitted.at, link } }),
        specApprovals,
        breakdownApprovals,
      });
    }
  } catch (error) {
    return whyNotRead(error);
  }
  return { approvals: { features } };
}

/** The labels that are on the issue now, each with who put it on and when, oldest first. */
function labellingsOf(events: readonly IssueEvent[]): (label: string) => Labelling[] {
  const on = new Map<string, Labelling[]>();
  const ordered = events
    .map((event) => ({ event, time: Date.parse(event.created_at ?? '') }))
    .filter(({ time }) => !Number.isNaN(time))
    .sort((a, b) => a.time - b.time);
  for (const { event, time } of ordered) {
    const name = event.label?.name;
    if (name === undefined) continue;
    const list = on.get(name) ?? [];
    if (event.event === 'labeled') {
      const login = event.actor?.login ?? 'unknown';
      list.push({
        by: { name: login, account: login },
        at: new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z'),
        time,
      });
    } else if (event.event === 'unlabeled') {
      list.pop();
    }
    on.set(name, list);
  }
  return (label) => on.get(label) ?? [];
}
