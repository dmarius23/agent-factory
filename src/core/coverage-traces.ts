import type { InventoryRow } from '../conventions/index.js';
import type { EntryPointState } from './coverage-types.js';
import type { ReportProblem } from './coverage-inventory.js';
import type { Feature } from './snapshot.js';

/** Which User stories trace to each entry point, those of approved Specs and those of the others. */
export interface Traces {
  approved: Map<string, string[]>;
  notApproved: Map<string, string[]>;
}

/** Who traces to each entry point, and a problem for each trace to an entry point the inventory does not have. */
export function collectTraces(
  features: readonly Feature[],
  rows: readonly InventoryRow[],
  report: ReportProblem,
): Traces {
  const names = new Set(rows.map(({ entryPoint }) => entryPoint));
  const approved = new Map<string, string[]>();
  const notApproved = new Map<string, string[]>();
  for (const feature of features) {
    const into = feature.specApproval?.ofCurrentVersion === true ? approved : notApproved;
    for (const userStory of feature.userStories) {
      for (const target of new Set(userStory.legacyEntryPoints)) {
        const name = target.slice('legacy:'.length).trim();
        if (!names.has(name)) {
          report(
            'coverage-trace-to-unknown-entry-point',
            userStory.id,
            userStory.link,
            `${userStory.id} traces to ${target}, and the inventory has no entry point with that name. Correct the name in the "Traces to:" line, or add the entry point to the inventory.`,
          );
          continue;
        }
        into.set(name, [...(into.get(name) ?? []), userStory.id]);
      }
    }
  }
  return { approved, notApproved };
}

/** The state of an entry point, from the first row of the table that applies. */
export function stateOf(row: InventoryRow, { approved, notApproved }: Traces): EntryPointState {
  if (row.retired !== '') return 'retired';
  if (approved.has(row.entryPoint)) return 'covered';
  return notApproved.has(row.entryPoint) ? 'in-draft' : 'gap';
}

/** A problem for each entry point that counts as covered only by a User story of another Feature. */
export function reportCoveredByAnotherFeature(
  rows: readonly InventoryRow[],
  traces: Traces,
  live: ReadonlySet<string>,
  link: string,
  report: ReportProblem,
): void {
  for (const row of rows) {
    const covering = traces.approved.get(row.entryPoint) ?? [];
    if (stateOf(row, traces) !== 'covered' || row.feature === '' || !live.has(row.feature)) {
      continue;
    }
    if (covering.some((id) => id.startsWith(`${row.feature}/`))) continue;
    report(
      'coverage-covered-by-another-feature',
      `legacy:${row.entryPoint}`,
      link,
      `${row.entryPoint} is assigned to ${row.feature} and is covered only by ${covering.join(', ')}, of another Feature. It counts as covered. Assign it to the Feature of that User story, or trace to it from a User story of ${row.feature}.`,
    );
  }
}
