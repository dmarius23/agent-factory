import type { ProjectConfiguration } from '../conventions/index.js';
import type { FeatureApprovalFacts } from '../core/index.js';
import { atlassianCredentials } from './atlassian-credentials.js';
import { approvalsFromLocalMarkdown } from './approvals-from-local-markdown.js';
import { noCredentials } from './failures.js';
import type { Unavailable } from './failures.js';
import { approvalsFromGitHubLabels } from './github-issue-approvals.js';
import { issuesGet } from './github-issues-store.js';
import { approvalsFromJira } from './jira-approvals.js';
import type { HttpFetch } from './recording.js';
import { NO_CREDENTIAL, githubToken } from './spec-pull-requests.js';
import type { GitHubOptions } from './spec-pull-requests.js';

/** What the breakdown approvals need of the machine: GitHub as the stores of GitHub have it, and Atlassian's `fetch` and environment. */
export type BreakdownOptions = GitHubOptions & { fetch: HttpFetch };

/**
 * The approvals of the breakdown of every Feature, as the Tracker records them: the move of the
 * Epic in Jira, the label on the issue in GitHub Issues, an approved and merged pull request that
 * adds the Ticket files in local markdown. A Spec store that keeps its own approvals, such as the
 * repository files, takes the breakdown from here, so that any Tracker works with it. Gives
 * nothing when the Project configuration names no way to read them, and the reason when the
 * Tracker cannot be read.
 */
export async function breakdownApprovalsOf(
  options: BreakdownOptions,
  configuration: ProjectConfiguration,
): Promise<{ features: FeatureApprovalFacts[] } | Unavailable | undefined> {
  const { tracker } = configuration;
  const noPages = new Map<string, string>();
  const noVersions = async (): Promise<[]> => [];
  let read;
  switch (tracker?.kind) {
    case 'jira': {
      if (tracker.epicStatuses === undefined) return undefined;
      const credentials = atlassianCredentials(options.environment);
      if (!credentials.ok) return noCredentials('Jira', credentials.reason);
      read = await approvalsFromJira({
        fetch: options.fetch,
        credentials,
        site: tracker.site,
        project: tracker.project,
        statuses: tracker.epicStatuses,
        pageSize: options.pageSize ?? 100,
        specPages: noPages,
        versionsOf: noVersions,
      });
      break;
    }
    case 'github-issues': {
      const token = await githubToken(options);
      if (token === undefined) return noCredentials('GitHub', NO_CREDENTIAL);
      read = await approvalsFromGitHubLabels({
        get: issuesGet(options, token, tracker.repository),
        repository: tracker.repository,
        pageSize: 100,
        specPages: noPages,
        versionsOf: noVersions,
      });
      break;
    }
    case 'local-markdown':
      read = await approvalsFromLocalMarkdown(options, configuration, { specs: false });
      break;
    default:
      return undefined;
  }
  if ('unavailable' in read) return read;
  return {
    features: read.approvals.features.filter(
      ({ breakdownApprovals }) => breakdownApprovals.length > 0,
    ),
  };
}
