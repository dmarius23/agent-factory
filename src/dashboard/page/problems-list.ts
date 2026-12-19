import { readCoverage } from '../../core/index.js';
import type { Feature, ProjectSnapshot } from '../../core/index.js';

/** What an entry of the list is: a problem of the snapshot or one of the findings beside it. */
export const PROBLEM_KINDS = [
  'problem',
  'drift',
  'unowned-code',
  'coverage-gap',
  'unassigned-entry-point',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

export const PROBLEM_KIND_LABELS: Record<ProblemKind, string> = {
  problem: 'Problem',
  drift: 'Drift finding',
  'unowned-code': 'Unowned code',
  'coverage-gap': 'Coverage gap',
  'unassigned-entry-point': 'Unassigned entry point',
};

export function isProblemKind(text: string | undefined): text is ProblemKind {
  return PROBLEM_KINDS.some((kind) => kind === text);
}

/** One line of the list. Every word of it comes from the snapshot; nothing is judged here. */
export interface ProblemEntry {
  kind: ProblemKind;
  severity: 'error' | 'warning';
  /** What it is about: an ID, a commit, `legacy:<entry point>` or `project`. */
  artifact: string;
  /** The short name of the Feature it belongs to. Left out for what belongs to none. */
  feature?: string;
  reason: string;
  fix: string;
  /** Where to look. Left out when the snapshot has no link. */
  link?: string | undefined;
}

/** The short name of the Feature that an artifact ID names: `payments`, `payments.T3`, `payments/S1`, `payments.Q2`. */
function featureOfArtifact(artifact: string, names: ReadonlySet<string>): string | undefined {
  const name = artifact.split(/[./]/)[0] ?? '';
  return names.has(name) ? name : undefined;
}

const shortId = (commit: string): string => commit.slice(0, 7);

function isDriftContent(content: unknown): content is {
  commit: string;
  message: string;
  link: string;
  clear: string;
} {
  if (typeof content !== 'object' || content === null) return false;
  return ['commit', 'message', 'link', 'clear'].every(
    (key) => key in content && typeof (content as Record<string, unknown>)[key] === 'string',
  );
}

function driftEntries(feature: Feature): ProblemEntry[] {
  return (feature.findings ?? [])
    .filter(({ by }) => by === 'drift')
    .flatMap(({ content }) =>
      isDriftContent(content)
        ? [
            {
              kind: 'drift' as const,
              severity: 'warning' as const,
              artifact: shortId(content.commit),
              feature: feature.name,
              reason: `Commit ${shortId(content.commit)} "${content.message}" touched the Area of ${feature.name} without citing a Ticket of it.`,
              fix: content.clear,
              link: content.link,
            },
          ]
        : [],
    );
}

function gapEntries(feature: Feature): ProblemEntry[] {
  const coverage = readCoverage(feature);
  if (coverage === undefined || coverage.state !== 'counted') return [];
  return coverage.gapList.map((gap) => ({
    kind: 'coverage-gap' as const,
    severity: 'warning' as const,
    artifact: `legacy:${gap.name}`,
    feature: feature.name,
    reason: `The entry point ${gap.name} (${gap.kind}, ${gap.where}) has no User story in an approved Spec.`,
    fix: `Write a User story in the Spec of ${feature.name} that traces to "legacy:${gap.name}", or retire the entry point with a reason in the inventory.`,
  }));
}

/**
 * Every problem of the snapshot and, where it has them, the drift findings, the unowned code, the
 * coverage gaps and the unassigned entry points, as one list: errors first, then warnings, each in
 * the order of the snapshot.
 */
export function problemEntries(snapshot: ProjectSnapshot): ProblemEntry[] {
  const names = new Set(
    [...snapshot.features, ...snapshot.droppedFeatures].map((feature) => feature.name),
  );
  const unowned = snapshot.unownedCode;
  const problems = snapshot.problems
    // The unowned code has its own entry, with its files.
    .filter((problem) => !('code' in problem && problem.code === 'unowned-code' && unowned))
    .map((problem): ProblemEntry => {
      const artifact = 'artifact' in problem ? problem.artifact : `line ${problem.place.line}`;
      const feature = 'artifact' in problem ? featureOfArtifact(artifact, names) : undefined;
      return {
        kind: 'problem',
        severity: problem.severity,
        artifact,
        ...(feature === undefined ? {} : { feature }),
        reason: problem.code,
        fix: problem.message,
        ...(problem.link === '' ? {} : { link: problem.link }),
      };
    });
  const unownedEntries: ProblemEntry[] =
    unowned === undefined
      ? []
      : [
          {
            kind: 'unowned-code',
            severity: unowned.severity,
            artifact: 'project',
            reason: `${unowned.files.length} ${unowned.files.length === 1 ? 'file on the default branch lies' : 'files on the default branch lie'} in no Area: ${unowned.files.join(', ')}.`,
            fix: unowned.message,
            ...(linkOfUnowned(snapshot) === undefined ? {} : { link: linkOfUnowned(snapshot) }),
          },
        ];
  const unassigned = (snapshot.coverage?.unassigned.entryPoints ?? []).map(
    (entry): ProblemEntry => ({
      kind: 'unassigned-entry-point',
      severity: 'warning',
      artifact: `legacy:${entry.name}`,
      reason: `The entry point ${entry.name} (${entry.kind}, ${entry.where}) is assigned to no Feature.`,
      fix: 'Put the short name of its Feature in the Feature column of the inventory, or retire it with a reason.',
    }),
  );
  const all = [
    ...problems,
    ...snapshot.features.flatMap(driftEntries),
    ...unownedEntries,
    ...snapshot.features.flatMap(gapEntries),
    ...unassigned,
  ];
  return [
    ...all.filter((entry) => entry.severity === 'error'),
    ...all.filter((entry) => entry.severity === 'warning'),
  ];
}

/** The link of the problem that stands for the unowned code, when the snapshot has it. */
function linkOfUnowned(snapshot: ProjectSnapshot): string | undefined {
  const problem = snapshot.problems.find(
    (candidate) => 'code' in candidate && candidate.code === 'unowned-code',
  );
  return problem === undefined || problem.link === '' ? undefined : problem.link;
}

/** The entries of one Feature and of one kind; a filter that is left out keeps everything. */
export function filterEntries(
  entries: readonly ProblemEntry[],
  filter: { feature?: string | undefined; kind?: ProblemKind | undefined },
): ProblemEntry[] {
  return entries.filter(
    (entry) =>
      (filter.feature === undefined || entry.feature === filter.feature) &&
      (filter.kind === undefined || entry.kind === filter.kind),
  );
}
