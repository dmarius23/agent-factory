import { parseArtifact } from '../conventions/index.js';
import type { Feature, Finding } from './snapshot.js';
import type { Sources } from './facts.js';

/** The state of one legacy entry point: a User story of an approved Spec traces to it, or none does. */
export interface EntryPointCoverage {
  name: string;
  state: 'covered' | 'gap';
}

/** What the coverage check finds about one Feature: its entry points, and how many are covered. */
export interface CoverageFinding {
  covered: number;
  gaps: number;
  /** How many entry points of the inventory are assigned to the Feature. */
  total: number;
  entryPoints: EntryPointCoverage[];
}

/** The key under which the coverage check puts its finding on a Feature. */
const BY = 'coverage';

/**
 * Compares the inventory of legacy entry points with the User stories of the approved Specs. The
 * result is one finding for each Feature that has entry points assigned to it. Nothing is stored
 * and nothing is changed: a gap puts no mark on the Feature and blocks nothing.
 */
export function coverageFindings(
  inventory: Sources['specStore']['inventory'],
  features: readonly Feature[],
  parse: (text: string, link: string) => ReturnType<typeof parseArtifact>,
): ({ feature: string } & Finding)[] {
  if (inventory === undefined) return [];
  const rows = parse(inventory.text, inventory.link).lines.filter(
    (line) => line.kind === 'inventory-row',
  );
  const tracedTo = new Set(
    features
      .filter((feature) => feature.specApproval?.ofCurrentVersion === true)
      .flatMap((feature) => feature.userStories)
      .flatMap((userStory) => userStory.legacyEntryPoints),
  );
  return features.flatMap((feature) => {
    const entryPoints = rows
      .filter((row) => row.feature === feature.name)
      .map(
        (row): EntryPointCoverage => ({
          name: row.entryPoint,
          state: tracedTo.has(`legacy:${row.entryPoint}`) ? 'covered' : 'gap',
        }),
      );
    if (entryPoints.length === 0) return [];
    const covered = entryPoints.filter(({ state }) => state === 'covered').length;
    const content: CoverageFinding = {
      covered,
      gaps: entryPoints.length - covered,
      total: entryPoints.length,
      entryPoints,
    };
    return [{ feature: feature.name, by: BY, content }];
  });
}
