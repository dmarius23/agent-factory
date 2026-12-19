import {
  buildProjectSnapshot,
  commitIdMatches,
  commitIdOf,
  driftSettingsOf,
} from '../core/index.js';
import type {
  AcceptedCommit,
  CommitFacts,
  DriftFinding,
  ExemptCommit,
  ProjectSnapshot,
  Sources,
  SpecWithoutAreaFinding,
  UnownedCode,
} from '../core/index.js';
import type { ProjectRead } from './read-project.js';

/** A drift finding of a Feature as the commands list it. */
export type ListedFinding =
  | ({ feature: string; kind: 'commit-without-ticket' } & DriftFinding)
  | { feature: string; kind: 'spec-without-area'; spec: string; clear: string };

/** What the commands say about drift: whether it is set up, and when it is, what the rules found. */
export type DriftView =
  | { setUp: false }
  | {
      setUp: true;
      findings: ListedFinding[];
      acceptedCommits: ({ feature: string } & AcceptedCommit)[];
      exemptCommits: ExemptCommit[];
      unownedCode?: UnownedCode;
    };

/** The line that says drift is not set up, as both commands print it. */
export const DRIFT_NOT_SET_UP =
  'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.';

/** The snapshot of the project, and what the drift rules found in it. */
export interface SnapshotWithDrift {
  snapshot: ProjectSnapshot;
  drift: DriftView;
}

/**
 * Builds the snapshot of a project that was read, with the drift rules run as its drift file says:
 * from its baseline, with its ignored paths. A project without a drift file runs no rule. With a
 * range of commits, `<from>..<to>`, the drift in the view is that of the commits after `from` up
 * to `to` only, whether or not they are on the default branch yet; `to` left out is the newest
 * commit. Gives the line to print when the range names a commit that the code does not have.
 */
export function snapshotWithDrift(
  read: Extract<ProjectRead, { ok: true }>,
  now: Date,
  range?: string,
): SnapshotWithDrift | { error: string } {
  const settings = driftSettingsOf(read.configuration);
  const base = { configuration: read.configuration, now };
  if (!settings.setUp) {
    const { files: _files, acceptedCommits: _accepted, ...code } = read.sources.code;
    const withoutDrift: Sources = {
      ...read.sources,
      code: { ...code, commits: code.commits.map(withoutPaths) },
    };
    return {
      snapshot: buildProjectSnapshot({ ...base, sources: withoutDrift }),
      drift: { setUp: false },
    };
  }
  const withSettings = (
    sources: Sources,
    since: string,
  ): Parameters<typeof buildProjectSnapshot>[0] => ({
    ...base,
    sources: {
      ...sources,
      code: {
        ...sources.code,
        ...(sources.code.driftSince === undefined && since !== '' ? { driftSince: since } : {}),
      },
    },
    ignoredPaths: settings.ignoredPaths,
  });
  const snapshot = buildProjectSnapshot(withSettings(read.sources, settings.since));
  if (range === undefined) return { snapshot, drift: viewOf(snapshot) };
  const judged = commitsOfRange(read.sources.code.commits, range, settings.since);
  if ('error' in judged) return judged;
  const { driftSince: _since, ...code } = read.sources.code;
  // The baseline of the drift file does not apply to a range that was asked for.
  const ranged = buildProjectSnapshot(
    withSettings(
      {
        ...read.sources,
        code: {
          ...code,
          commits: code.commits.map((commit) =>
            judged.ids.has(commitIdOf(commit))
              ? { ...commit, onDefaultBranch: true }
              : withoutPaths(commit),
          ),
        },
      },
      '',
    ),
  );
  return { snapshot, drift: viewOf(ranged) };
}

/** The commit without its paths: the drift rules judge no commit without them. */
function withoutPaths({ paths: _paths, ...commit }: CommitFacts): CommitFacts {
  return commit;
}

/**
 * The IDs of the commits after `from`, up to `to`, or an error line. The baseline of the drift file
 * may stand as `from`: the commits are those after it, so none of them is the baseline itself.
 */
function commitsOfRange(
  commits: readonly CommitFacts[],
  range: string,
  baseline: string,
): { ids: Set<string> } | { error: string } {
  const parts = range.split('..');
  const [from = '', to = ''] = parts;
  if (parts.length !== 2 || from === '') {
    return {
      error: `"${range}" is not a range of commits. Write the range as <from>..<to>, or <from>.. to go up to the newest commit.`,
    };
  }
  const position = (written: string): number =>
    commits.findIndex((commit) => commitIdMatches(commitIdOf(commit), written));
  const first =
    position(from) < 0 &&
    baseline !== '' &&
    (commitIdMatches(baseline, from) || commitIdMatches(from, baseline))
      ? commits.length
      : position(from);
  const last = to === '' ? 0 : position(to);
  const unknown = [...(first < 0 ? [from] : []), ...(last < 0 ? [to] : [])][0];
  if (unknown !== undefined) {
    return {
      error: `The range names the commit ${unknown}, and the code has no commit with that ID. Correct the range, or fetch the branch that holds the commit.`,
    };
  }
  if (first < last) {
    return {
      error: `The range ${range} is the wrong way round: ${from} is newer than ${to}. Write the older commit first.`,
    };
  }
  return { ids: new Set(commits.slice(last, first).map(commitIdOf)) };
}

/** Whether the content of a drift finding is that of an approved Spec without an Area. */
function isSpecWithoutArea(content: unknown): content is SpecWithoutAreaFinding {
  return (
    typeof content === 'object' &&
    content !== null &&
    'kind' in content &&
    content.kind === 'spec-without-area'
  );
}

/** Whether the content of a drift finding is that of a commit that cites no Ticket. */
function isCommitWithoutTicket(content: unknown): content is DriftFinding {
  return typeof content === 'object' && content !== null && 'commit' in content;
}

/** What the drift rules found in a snapshot. */
function viewOf(snapshot: ProjectSnapshot): DriftView {
  const findings = snapshot.features.flatMap((feature) =>
    (feature.findings ?? []).flatMap((finding): ListedFinding[] => {
      if (finding.by !== 'drift') return [];
      const { content } = finding;
      if (isSpecWithoutArea(content)) {
        return [{ feature: feature.name, ...content }];
      }
      return isCommitWithoutTicket(content)
        ? [{ feature: feature.name, kind: 'commit-without-ticket', ...content }]
        : [];
    }),
  );
  return {
    setUp: true,
    findings,
    acceptedCommits: snapshot.features.flatMap((feature) =>
      (feature.acceptedCommits ?? []).map((commit) => ({ feature: feature.name, ...commit })),
    ),
    exemptCommits: snapshot.exemptCommits,
    ...(snapshot.unownedCode === undefined ? {} : { unownedCode: snapshot.unownedCode }),
  };
}
