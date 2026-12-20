import { readCoverage } from '../../core/index.js';
import type { Feature, ProjectSnapshot } from '../../core/index.js';
import { isDriftFinding, shortId } from './helpers.js';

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

function driftEntries(feature: Feature): ProblemEntry[] {
  return (feature.findings ?? [])
    .filter(({ by }) => by === 'drift')
    .flatMap(({ content }) =>
      isDriftFinding(content)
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
        reason: readableReason(problem),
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

/** A short sentence for each problem code the page knows. The fix stays in the message of the problem. */
const PROBLEM_REASONS: Record<string, string> = {
  'accepted-commit-ambiguous-commit': 'An accepted commit names more than one commit.',
  'accepted-commit-unknown-commit': 'An accepted commit is not in the repository.',
  'accepted-commit-unknown-ticket': 'An accepted commit cites a Ticket that does not exist.',
  'accepted-commit-unreadable': 'The accepted-commits file cannot be read.',
  'approved-breakdown-has-no-tickets': 'An approved breakdown has no Tickets.',
  'commit-cites-unknown-ticket': 'A commit cites a Ticket that does not exist.',
  'configuration-block-missing': 'The Project configuration block is missing.',
  'configuration-block-not-closed': 'The Project configuration block is not closed.',
  'configuration-block-unreadable': 'The Project configuration block cannot be read.',
  'configuration-key-secret': 'The Project configuration holds something that looks like a secret.',
  'configuration-key-unknown': 'The Project configuration has a key that is not known.',
  'dependency-circle': 'Features depend on each other in a circle.',
  'dependency-on-dropped-feature': 'A Feature depends on a Feature that was dropped.',
  'dependency-on-unknown-feature': 'A Feature depends on a Feature that is not in the project.',
  'depends-on-self': 'A Feature depends on itself.',
  'depends-on-stage-unknown': 'A "Depends on:" line names a stage that does not exist.',
  'depends-on-target-invalid': 'A "Depends on:" line has a target that is not valid.',
  'drift-baseline-not-found': 'The drift baseline is not in the repository.',
  'ticket-status-differs-from-git': 'The Tracker is behind what git shows for a Ticket.',
  'epic-status-differs-from-git': 'The Tracker is behind what git shows for a Feature.',
  'feature-line-missing': 'A Feature record has no "Feature:" line.',
  'feature-short-name-invalid': 'The short name of a Feature is not valid.',
  'id-on-two-artifacts': 'Two artifacts have the same ID.',
  'line-colon-missing': 'A link line has no colon.',
  'line-key-capitals': 'A link line is written with the wrong capitals.',
  'line-key-emphasis': 'A link line is written in bold or italics.',
  'line-key-misspelled': 'A link line is misspelled.',
  'line-on-wrong-artifact': 'A link line stands on the wrong kind of artifact.',
  'line-space-before-colon': 'A link line has a space before the colon.',
  'line-space-missing': 'A link line has no space after the colon.',
  'line-target-invalid': 'A link line has a target that is not valid.',
  'line-target-missing': 'A link line has no target.',
  'question-line-target-invalid': 'A line of a Question has a target that is not valid.',
  'source-extracted-without-origin': 'An extracted Spec says nothing about where it came from.',
  'source-line-unreadable': 'The "Source:" line of a Spec cannot be read.',
  'spec-without-source-line': 'A Spec has no "Source:" line.',
  'ticket-id-capital-in-feature': 'A Ticket ID has a capital letter in its Feature name.',
  'ticket-id-feature-too-long': 'A Ticket ID has a Feature name that is too long.',
  'ticket-id-lower-case-t': 'A Ticket ID has a lower-case t.',
  'ticket-id-number-zero': 'A Ticket ID has the number 0.',
  'traces-to-target-invalid': 'A "Traces to:" line has a target that is not valid.',
  'traces-to-without-user-story': 'A "Traces to:" line stands outside a User story.',
  'unowned-code': 'Code on the default branch lies in no Area.',
  'user-story-line-without-user-story': 'A line of a User story stands outside a User story.',
  'user-story-traces-to-unknown-requirement':
    'A User story traces to a Requirement that does not exist.',
  'user-story-without-ticket': 'A User story has no Ticket.',
};

/** What a problem is, in a sentence: the one of its code, or its message when the code is not known. */
export function readableReason(problem: { code: string; message: string }): string {
  return PROBLEM_REASONS[problem.code] ?? problem.message;
}
