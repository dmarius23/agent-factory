import { parseArtifact } from '../conventions/index.js';
import type { ArtifactKind } from '../conventions/index.js';
import type { CodeFacts, CommitFacts, SpecFacts } from './facts.js';
import { acceptanceFor, commitIdMatches, commitIdOf } from './accepted-commits.js';
import type { Acceptance, AcceptedCommit } from './accepted-commits.js';
import type { ExemptCommit, Finding, RuleProblem } from './snapshot.js';

/** The `by` of the findings of drift: the feature of the extension that finds them. */
export const DRIFT = 'drift';

/**
 * A commit on the default branch that touches the Area of a Feature and cites none of its Tickets.
 * The content of a finding whose `by` is `drift`.
 */
export interface DriftFinding {
  /** The ID of the commit. */
  commit: string;
  message: string;
  /** The name of the author. Left out when the code does not say. */
  author?: string;
  /** When the commit was made, as ISO 8601 in UTC. Left out when the code does not say. */
  date?: string;
  /** The files of the commit that lie inside the Area of the Feature, in the order the commit lists them. */
  files: string[];
  /** The link of the commit. */
  link: string;
  /** The line that would clear the finding: what to add to the accepted-commits file. */
  clear: string;
}

/** What the commit rule found: the findings on the Features and the commits it exempted. */
export interface DriftResult {
  findings: ({ feature: string } & Finding)[];
  exempt: ExemptCommit[];
  /** The commits that the accepted-commits file cleared, on the Feature they were cleared for. */
  accepted: ({ feature: string } & AcceptedCommit)[];
  /** One warning when the code does not list the baseline: no commit is judged then. */
  problems: DriftBaselineProblem[];
}

/** The baseline of drift is not among the commits of the code. Its artifact is `project`. */
export type DriftBaselineProblem = RuleProblem<'drift-baseline-not-found'>;

/** What the commit rule is told besides the commits. */
export interface DriftOptions {
  /** The Conventional Commits types that need no Ticket, from the drift file. */
  exemptTypes: readonly string[];
  /** The repository the warning about the baseline points to. Without it, the warning has no link. */
  repository?: string | undefined;
}

/**
 * Works out the drift findings of the commit rule: each commit on the default branch after the
 * baseline is exempt when it is a merge commit or has an exempt type or touches no Area; otherwise,
 * for each Feature whose Area it touches, it has to cite a Ticket of that Feature, in its message
 * or in the title or branch name of the pull request that produced it. A Ticket that does not
 * exist is no citation; one closed as wontfix is. `commits` are those of the code, the newest
 * first, and `ticketIds` the Ticket IDs the Tracker has. When the code gives a baseline and does
 * not list it, no commit is judged and one warning says so. Nothing is stored: the findings are
 * worked out again on every call.
 */
export function driftFindings(
  specs: readonly SpecFacts[],
  code: Pick<CodeFacts, 'commits' | 'driftSince'>,
  ticketIds: ReadonlySet<string>,
  accepted: ReadonlyMap<string, Acceptance>,
  options: DriftOptions,
): DriftResult {
  const areas = areasOf(specs);
  const result: DriftResult = { findings: [], exempt: [], accepted: [], problems: [] };
  const commits = judged(code);
  if (commits === undefined) {
    result.problems.push({
      code: 'drift-baseline-not-found',
      severity: 'warning',
      artifact: 'project',
      message: `Baseline commit not found: ${code.driftSince ?? ''} is none of the commits of the default branch, so no commit is judged. Fetch the default branch, or set "drift-since" in docs/agents/drift.md to a commit of the default branch.`,
      link: options.repository === undefined ? '' : `https://github.com/${options.repository}`,
    });
    return result;
  }
  for (const commit of commits) {
    const { paths } = commit;
    if (!commit.onDefaultBranch || paths === undefined) continue;
    const id = commitIdOf(commit);
    const exempt = (reason: ExemptCommit['reason']): void => {
      result.exempt.push({
        commit: id,
        message: commit.message,
        ...authorAndDate(commit),
        reason,
        link: commit.link,
      });
    };
    if (commit.merge === true) {
      exempt('merge');
      continue;
    }
    if (options.exemptTypes.includes(typeOf(commit.message))) {
      exempt('type');
      continue;
    }
    const touched = [...areas].flatMap(([feature, matchers]) => {
      const files = paths.filter((path) => matchers.some((matches) => matches(path)));
      return files.length === 0 ? [] : [{ feature, files }];
    });
    if (touched.length === 0) {
      exempt('outside-areas');
      continue;
    }
    const cited = citedFeatures(commit, ticketIds);
    for (const { feature, files } of touched) {
      if (cited.has(feature)) continue;
      const acceptance = acceptanceFor(accepted.get(id), feature);
      if (acceptance !== undefined) {
        result.accepted.push({
          feature,
          commit: id,
          message: commit.message,
          ...authorAndDate(commit),
          ...acceptance,
          link: commit.link,
        });
        continue;
      }
      const content: DriftFinding = {
        commit: id,
        message: commit.message,
        ...authorAndDate(commit),
        files,
        link: commit.link,
        clear: `Add one line to the accepted-commits file: "${id} ${feature}.T<n>" to say which Ticket of ${feature} the commit belongs to, or "${id} none: <reason>" to say that it needs none.`,
      };
      result.findings.push({ feature, by: DRIFT, content });
    }
  }
  return result;
}

/** The author name and date of a commit, each left out when the code does not say. */
function authorAndDate(commit: CommitFacts): { author?: string; date?: string } {
  return {
    ...(commit.author === undefined ? {} : { author: commit.author.name }),
    ...(commit.date === undefined ? {} : { date: commit.date }),
  };
}

/**
 * The commits after the baseline: those listed before it, as the newest come first. Every commit
 * without a baseline. Nothing, not even an empty list, when the code does not list the baseline.
 */
function judged({
  commits,
  driftSince,
}: Pick<CodeFacts, 'commits' | 'driftSince'>): CommitFacts[] | undefined {
  if (driftSince === undefined) return [...commits];
  const at = commits.findIndex((commit) => commitIdMatches(commitIdOf(commit), driftSince));
  return at < 0 ? undefined : commits.slice(0, at);
}

/** The Conventional Commits type at the start of the message, in lower case. Empty when there is none. */
function typeOf(message: string): string {
  return /^(\w+)(?:\([^)]*\))?!?:/.exec(message)?.[1]?.toLowerCase() ?? '';
}

/** The short names of the Features whose existing Tickets the commit or its pull request cites. */
function citedFeatures(commit: CommitFacts, ticketIds: ReadonlySet<string>): Set<string> {
  const texts: [string, ArtifactKind][] = [[commit.message, 'commit-message']];
  if (commit.pullRequest !== undefined) {
    texts.push([commit.pullRequest.title, 'pull-request-title']);
    texts.push([commit.pullRequest.branch, 'branch-name']);
  }
  const features = new Set<string>();
  for (const [text, kind] of texts) {
    for (const cited of parseArtifact(text, kind).ids) {
      if (cited.kind === 'ticket' && ticketIds.has(cited.id))
        features.add(cited.id.split('.')[0] ?? '');
    }
  }
  return features;
}

/** The path patterns of the `Area:` lines of a Spec text, in the order they are written. */
export function areaPatternsOf(text: string): string[] {
  return parseArtifact(text, 'spec').lines.flatMap((line) =>
    line.kind === 'area' ? line.patterns.map(({ value }) => value) : [],
  );
}

/** The Area of each Feature that has a Spec with an `Area:` line, as one matcher per pattern. */
export function areasOf(specs: readonly SpecFacts[]): Map<string, ((path: string) => boolean)[]> {
  const areas = new Map<string, ((path: string) => boolean)[]>();
  for (const spec of specs) {
    if (areas.has(spec.feature)) continue;
    const patterns = areaPatternsOf(spec.text);
    if (patterns.length > 0) areas.set(spec.feature, patterns.map(matcherOf));
  }
  return areas;
}

/** Turns a path pattern in the usual glob form into a test: `**` crosses folders, `*` and `?` do not. */
export function matcherOf(pattern: string): (path: string) => boolean {
  let source = '';
  for (let at = 0; at < pattern.length; at += 1) {
    const character = pattern.charAt(at);
    if (character === '*' && pattern.charAt(at + 1) === '*') {
      const slash = pattern.charAt(at + 2) === '/';
      source += slash ? '(?:.*/)?' : '.*';
      at += slash ? 2 : 1;
    } else if (character === '*') {
      source += '[^/]*';
    } else if (character === '?') {
      source += '[^/]';
    } else {
      source += character.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  const regular = new RegExp(`^${source}$`);
  return (path) => regular.test(path);
}
