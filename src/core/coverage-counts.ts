import type { InventoryRow } from '../conventions/index.js';
import type {
  Counts,
  CoverageFinding,
  EntryPointState,
  FeatureCoverage,
  NoEntryPointsFinding,
  ProjectCoverage,
} from './coverage-types.js';
import { placeOf } from './coverage-inventory.js';
import type { InventoryRead } from './coverage-inventory.js';
import { stateOf } from './coverage-traces.js';
import type { Traces } from './coverage-traces.js';
import type { Feature } from './snapshot.js';

/** Covered plus retired over the total, as a whole percentage, rounded. 0 when the total is 0. */
export function percentOf({ covered, retired, total }: Counts): number {
  return total === 0 ? 0 : Math.round(((covered + retired) / total) * 100);
}

/** The finding of one Feature, and whether it shows Unknown. */
export function findingOf(
  feature: Feature,
  rows: readonly InventoryRow[],
  traces: Traces,
  provisional: boolean,
): FeatureCoverage {
  const own = rows.filter((row) => row.feature === feature.name);
  if (own.length === 0) {
    const extracted = feature.specSource?.origin === 'extracted';
    const none: NoEntryPointsFinding = {
      state: extracted ? 'unknown' : 'not-applicable',
      provisional,
    };
    return none;
  }
  const states = own.map((row) => ({ row, state: stateOf(row, traces) }));
  const count = (state: EntryPointState) => states.filter((s) => s.state === state).length;
  const counts: Counts = {
    covered: count('covered'),
    inDraft: count('in-draft'),
    retired: count('retired'),
    gaps: count('gap'),
    total: own.length,
  };
  const counted: CoverageFinding = {
    state: 'counted',
    provisional,
    ...counts,
    percent: percentOf(counts),
    gapList: states.filter((s) => s.state === 'gap').map(({ row }) => placeOf(row)),
    entryPoints: states.map(({ row, state }) => ({ name: row.entryPoint, state })),
  };
  return counted;
}

/** The coverage of the project: the sum of the Features that have entry points, and what is left out. */
export function projectOf(
  findings: readonly { feature: string; content: FeatureCoverage }[],
  rows: readonly InventoryRow[],
  inventory: InventoryRead,
  provisional: boolean,
): ProjectCoverage {
  const sum: Counts = { covered: 0, inDraft: 0, retired: 0, gaps: 0, total: 0 };
  const unknownFeatures: string[] = [];
  for (const { feature, content } of findings) {
    if (content.state === 'unknown') unknownFeatures.push(feature);
    if (content.state !== 'counted') continue;
    sum.covered += content.covered;
    sum.inDraft += content.inDraft;
    sum.retired += content.retired;
    sum.gaps += content.gaps;
    sum.total += content.total;
  }
  // A retired entry point needs no Feature: it is not a thing nobody has looked at.
  const unassigned = rows.filter((row) => row.feature === '' && row.retired === '').map(placeOf);
  return {
    ...sum,
    ...(sum.total === 0 ? {} : { percent: percentOf(sum) }),
    unknownFeatures,
    provisional,
    ...(inventory.scanned === undefined ? {} : { scanned: inventory.scanned }),
    ...(inventory.confirmedBy === undefined ? {} : { confirmedBy: inventory.confirmedBy }),
    unassigned: { count: unassigned.length, entryPoints: unassigned },
  };
}
