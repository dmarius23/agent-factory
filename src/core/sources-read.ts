import { groupBy } from './group-by.js';
import type { FailureReason, Sources, SourceName } from './facts.js';
import type {
  ExtractionProblem,
  Feature,
  Finding,
  SourceReading,
  ProjectProblem,
} from './snapshot.js';
import type { TraceProblem } from './trace-links.js';

const ALL_SOURCES: readonly SourceName[] = ['tracker', 'spec-store', 'approvals', 'code'];

/** Which sources were read, and for each that was not, the reason it gave. */
export interface SourcesRead {
  readings: SourceReading[];
  /** Whether the source was read. */
  wasRead: (source: SourceName) => boolean;
}

export function sourcesRead(sources: Pick<Sources, 'unreadable'>): SourcesRead {
  const reasons = new Map<SourceName, { reason: string; failure?: FailureReason }>();
  for (const { source, reason, failure } of sources.unreadable ?? []) {
    if (!reasons.has(source)) reasons.set(source, { reason, ...(failure ? { failure } : {}) });
  }
  return {
    readings: ALL_SOURCES.map((source): SourceReading => {
      const unread = reasons.get(source);
      return unread === undefined ? { source, read: true } : { source, read: false, ...unread };
    }),
    wasRead: (source) => !reasons.has(source),
  };
}

/** The codes of the problems that need a fact of the Spec store: what a Spec says about its User stories. */
const NEEDS_THE_SPEC_STORE: readonly string[] = [
  'ticket-traces-to-another-feature',
  'ticket-traces-to-unknown-user-story',
];

/** The codes of the problems that need a fact of the Tracker: which Tickets and Questions exist. */
const NEEDS_THE_TRACKER: readonly (TraceProblem['code'] | ExtractionProblem['code'])[] = [
  'commit-cites-unknown-ticket',
  'user-story-names-unknown-question',
  'user-story-open-on-answered-question',
];

/** The problems that can still be told when a source cannot be read: those that need its facts are left out, so that none is guessed. */
export function withoutGuessedProblems(
  problems: readonly ProjectProblem[],
  read: SourcesRead,
): ProjectProblem[] {
  return problems.filter(
    (problem) =>
      (read.wasRead('spec-store') || !NEEDS_THE_SPEC_STORE.includes(problem.code)) &&
      (read.wasRead('tracker') || !(NEEDS_THE_TRACKER as readonly string[]).includes(problem.code)),
  );
}

/** The errors before the warnings, and the order the problems were found in within each. */
export function errorsFirst(problems: readonly ProjectProblem[]): ProjectProblem[] {
  return [
    ...problems.filter((problem) => problem.severity === 'error'),
    ...problems.filter((problem) => problem.severity !== 'error'),
  ];
}

/** Puts the findings on the Features they are about, in the order they were given. A finding about no Feature is left out. */
export function withFindings(
  features: readonly Feature[],
  findings: readonly ({ feature: string } & Finding)[],
): Feature[] {
  const byFeature = groupBy(findings, ({ feature }) => feature);
  return features.map((feature) => {
    const found = byFeature.get(feature.name);
    return found === undefined
      ? feature
      : { ...feature, findings: found.map(({ by, content }) => ({ by, content })) };
  });
}

/** The facts of the sources, with those of a source that could not be read left empty: nothing is worked out from them. */
export function factsOfTheSourcesRead(sources: Sources): Omit<Sources, 'unreadable'> {
  const { wasRead } = sourcesRead(sources);
  return {
    tracker: wasRead('tracker') ? sources.tracker : { features: [], tickets: [], questions: [] },
    specStore: wasRead('spec-store') ? sources.specStore : { specs: [] },
    approvals: wasRead('approvals') ? sources.approvals : { features: [] },
    code: wasRead('code')
      ? sources.code
      : { unmergedBranches: [], commits: [], openPullRequests: [] },
  };
}
