import type { Feature, RuleProblem } from './snapshot.js';

/**
 * The state of one legacy entry point, from the first row of the table that applies: it is retired,
 * a User story of an approved Spec traces to it, a User story of a Spec that is not approved (or
 * of an edit made after the approval) traces to it, or none does.
 */
export type EntryPointState = 'retired' | 'covered' | 'in-draft' | 'gap';

/** The state of one legacy entry point assigned to a Feature. */
export interface EntryPointCoverage {
  name: string;
  state: EntryPointState;
}

/** A legacy entry point as the inventory lists it, for the lists of gaps and of unassigned entry points. */
export interface EntryPointPlace {
  name: string;
  /** The Kind column as written. */
  kind: string;
  /** The Where in the code column as written. */
  where: string;
}

/** How many entry points are in each state: for one Feature, or for the project. */
export interface Counts {
  covered: number;
  inDraft: number;
  retired: number;
  gaps: number;
  total: number;
}

/** What the coverage check finds about one Feature: its entry points, and how many are in each state. */
export interface CoverageFinding extends Counts {
  /** The Feature has entry points assigned, and these are the numbers. */
  state: 'counted';
  /** Whether the result comes from an inventory that nobody has confirmed. */
  provisional: boolean;
  /** Covered plus retired over the total, as a whole percentage, rounded. */
  percent: number;
  /** The gaps, each with its kind and its place in the code, in the order of the inventory. */
  gapList: EntryPointPlace[];
  entryPoints: EntryPointCoverage[];
}

/**
 * What the coverage check finds about a Feature that has no entry points assigned: Unknown when
 * its Spec was extracted, so that a part of the system that was never inventoried does not look
 * covered, and Not applicable when its Spec was written or it has none. A project that has no
 * inventory has no finding at all: every Feature is Not applicable there, and nothing is reported.
 */
export interface NoEntryPointsFinding {
  state: 'unknown' | 'not-applicable';
  /** Whether the result comes from an inventory that nobody has confirmed. */
  provisional: boolean;
}

/** What the coverage check finds about one Feature. */
export type FeatureCoverage = CoverageFinding | NoEntryPointsFinding;

/** What the coverage check finds about the project as a whole. Left out when the project has no inventory. */
/** The `Counts` are those of the entry points assigned to a Feature of the project: those of no Feature are left out. */
export interface ProjectCoverage extends Counts {
  /** Covered plus retired over the total, as a whole percentage, rounded. Left out when the total is 0. */
  percent?: number;
  /** The Features that show Unknown, which the number leaves out, in the order of the Tracker. */
  unknownFeatures: string[];
  /** Whether the number comes from an inventory that nobody has confirmed. */
  provisional: boolean;
  /** What the `Scanned:` line of the inventory says. Left out when it has none. */
  scanned?: string;
  /** What the `Confirmed by:` line of the inventory says. Left out when it has none or it is empty. */
  confirmedBy?: string;
  /** The entry points that are assigned to no Feature and are not retired. */
  unassigned: { count: number; entryPoints: EntryPointPlace[] };
}

/**
 * Something wrong in the inventory or in the traces to it. They are warnings, as gaps are: the
 * coverage check informs and never fails the check command. The artifact is the entry point as
 * `legacy:<name>`, or the User story that traces to an entry point the inventory does not have.
 */
export type CoverageProblem = RuleProblem<
  | 'coverage-trace-to-unknown-entry-point'
  | 'coverage-entry-point-of-unknown-feature'
  | 'coverage-entry-point-twice'
  | 'coverage-entry-point-kind-unknown'
  | 'coverage-covered-by-another-feature'
>;

/** The key under which the coverage check puts its finding on a Feature. */
export const COVERAGE = 'coverage';

/** Whether something a feature of the extension attached is the finding of the coverage check. */
function isFeatureCoverage(content: unknown): content is FeatureCoverage {
  if (typeof content !== 'object' || content === null || !('state' in content)) return false;
  return (
    content.state === 'counted' || content.state === 'unknown' || content.state === 'not-applicable'
  );
}

/** The coverage finding of a Feature, when it has one: a Feature has none in a project without an inventory. */
export function readCoverage(feature: Pick<Feature, 'findings'>): FeatureCoverage | undefined {
  const found = feature.findings?.find(({ by }) => by === COVERAGE)?.content;
  return isFeatureCoverage(found) ? found : undefined;
}
