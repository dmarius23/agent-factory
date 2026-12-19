import type { ProjectConfiguration } from '../conventions/index.js';
import type { ApprovalFacts, FeatureApprovalFacts } from '../core/index.js';
import { noCredentials } from './failures.js';
import type { Unavailable } from './failures.js';
import { issuesGet, whyNotRead } from './github-issues-store.js';
import { folderOf, pullsWithFiles } from './local-markdown-pulls.js';
import { placeOf } from './local-markdown-store.js';
import { approverOf, utc } from './repository-spec-store.js';
import { NO_CREDENTIAL, allOf, githubToken } from './spec-pull-requests.js';
import type { GitHubOptions, Review } from './spec-pull-requests.js';

const SPEC_APPROVED = /^\+Spec approved:[^\S\n]*(\S+)/m;
const NO_CODE =
  'The approvals of a local markdown Tracker are read from the pull requests on GitHub, so the Project configuration needs the "code" block (git-host, repository, default-branch) in docs/agents/issue-tracker.md.';

/**
 * The submission and the approvals of the Features of a local markdown Tracker, read from its
 * pull requests on GitHub. A merged pull request with an approving review that adds a `Spec
 * approved:` line to a feature file is the approval of the Spec in the version the line names, and
 * an open one is the Spec submitted. A merged pull request with an approving review that adds
 * Ticket files is the approval of the breakdown. Whoever approved the pull request is the approver,
 * and the merge is the moment. With `specs` false only the breakdown is read: the Spec store keeps
 * the approvals of the Specs. Gives the reason instead when GitHub cannot be read.
 */
export async function approvalsFromLocalMarkdown(
  options: GitHubOptions,
  configuration: ProjectConfiguration,
  { specs }: { specs: boolean },
): Promise<{ approvals: ApprovalFacts } | Unavailable> {
  const { tracker, code } = configuration;
  if (tracker?.kind !== 'local-markdown') return { approvals: { features: [] } };
  if (code?.gitHost !== 'github') return { unavailable: NO_CODE, failure: 'not-found' };
  const token = await githubToken(options);
  if (token === undefined) return noCredentials('GitHub', NO_CREDENTIAL);

  const folder = folderOf(tracker.folder);
  const pageSize = options.pageSize ?? 100;
  const entries = new Map<string, FeatureApprovalFacts>();
  const entryOf = (feature: string): FeatureApprovalFacts => {
    const known = entries.get(feature) ?? { feature, specApprovals: [], breakdownApprovals: [] };
    entries.set(feature, known);
    return known;
  };
  try {
    const get = issuesGet(options, token, code.repository, { of: 'pull requests', under: 'code' });
    if (specs) {
      for (const { pull, files } of await pullsWithFiles(get, 'open', folder, pageSize)) {
        for (const feature of specLinesOf(folder, files).keys()) {
          const entry = entryOf(feature);
          const at = utc(pull.created_at);
          if (entry.specSubmitted === undefined || entry.specSubmitted.at < at) {
            entry.specSubmitted = { at, link: pull.html_url ?? '' };
          }
        }
      }
    }
    for (const { pull, files } of await pullsWithFiles(get, 'closed', folder, pageSize)) {
      const versions = specs ? specLinesOf(folder, files) : new Map<string, string>();
      const breakdowns = new Set(
        files.flatMap(({ filename, status }) => {
          const place = status === 'added' ? placeOf(folder, filename) : undefined;
          return place?.kind === 'ticket' ? [place.feature] : [];
        }),
      );
      if (versions.size === 0 && breakdowns.size === 0) continue;
      const approver = approverOf(
        await allOf<Review>(get, `/pulls/${pull.number}/reviews`, pageSize),
      );
      if (approver === undefined) continue;
      const by = { name: approver, account: approver };
      const at = utc(pull.merged_at ?? undefined);
      const link = pull.html_url ?? '';
      for (const [feature, version] of versions) {
        const entry = entryOf(feature);
        entry.specApprovals.push({ by, at, version, link });
        // A Spec that was approved was submitted: the pull request was opened to have it approved.
        const opened = utc(pull.created_at);
        if (entry.specSubmitted === undefined || entry.specSubmitted.at < opened) {
          entry.specSubmitted = { at: opened, link };
        }
      }
      for (const feature of breakdowns) entryOf(feature).breakdownApprovals.push({ by, at, link });
    }
  } catch (error) {
    return whyNotRead(error);
  }
  return {
    approvals: {
      features: [...entries.values()].sort((a, b) => a.feature.localeCompare(b.feature)),
    },
  };
}

/** The version that each feature file of the pull request names in a `Spec approved:` line it adds, by Feature. */
function specLinesOf(
  folder: string,
  files: readonly { filename: string; patch?: string }[],
): Map<string, string> {
  const versions = new Map<string, string>();
  for (const { filename, patch } of files) {
    const place = placeOf(folder, filename);
    const version = place?.kind === 'feature' ? SPEC_APPROVED.exec(patch ?? '')?.[1] : undefined;
    if (place !== undefined && version !== undefined) versions.set(place.feature, version);
  }
  return versions;
}
