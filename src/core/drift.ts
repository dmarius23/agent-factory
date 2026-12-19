import { parseArtifact } from '../conventions/index.js';
import type { CommitFacts, SpecFacts } from './facts.js';
import type { Finding } from './snapshot.js';
import type { Commit } from './trace-links.js';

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
}

/**
 * Works out the drift findings of the commit rule: for each Feature whose Area a commit on the
 * default branch touches, the commit has to cite a Ticket of that Feature. `commits` are the
 * commits of the code and `linked` the same commits with the Tickets they cite that exist, in the
 * same order. Nothing is stored: the findings are worked out again on every call.
 */
export function driftFindings(
  specs: readonly SpecFacts[],
  commits: readonly CommitFacts[],
  linked: readonly Commit[],
): ({ feature: string } & Finding)[] {
  const areas = areasOf(specs);
  const findings: ({ feature: string } & Finding)[] = [];
  commits.forEach((commit, index) => {
    const { paths } = commit;
    if (!commit.onDefaultBranch || paths === undefined) return;
    const cited = new Set((linked[index]?.tickets ?? []).map((id) => id.split('.')[0]));
    for (const [feature, matchers] of areas) {
      const files = paths.filter((path) => matchers.some((matches) => matches(path)));
      if (files.length === 0 || cited.has(feature)) continue;
      const content: DriftFinding = {
        commit: commit.id ?? commit.link.split('/').pop() ?? commit.link,
        message: commit.message,
        ...(commit.author === undefined ? {} : { author: commit.author.name }),
        ...(commit.date === undefined ? {} : { date: commit.date }),
        files,
        link: commit.link,
      };
      findings.push({ feature, by: DRIFT, content });
    }
  });
  return findings;
}

/** The Area of each Feature that has a Spec with an `Area:` line, as one matcher per pattern. */
export function areasOf(specs: readonly SpecFacts[]): Map<string, ((path: string) => boolean)[]> {
  const areas = new Map<string, ((path: string) => boolean)[]>();
  for (const spec of specs) {
    if (areas.has(spec.feature)) continue;
    const patterns = parseArtifact(spec.text, 'spec').lines.flatMap((line) =>
      line.kind === 'area' ? line.patterns.map(({ value }) => value) : [],
    );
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
