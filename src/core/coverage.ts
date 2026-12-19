import type { parseArtifact } from '../conventions/index.js';
import type { Sources } from './facts.js';
import type { Feature, Finding } from './snapshot.js';
import { COVERAGE } from './coverage-types.js';
import type { CoverageProblem, FeatureCoverage, ProjectCoverage } from './coverage-types.js';
import { readInventory } from './coverage-inventory.js';
import { collectTraces, reportCoveredByAnotherFeature } from './coverage-traces.js';
import { findingOf, projectOf } from './coverage-counts.js';

export { inventoryParser } from './coverage-inventory.js';

/** What the coverage check gives: a finding for each live Feature, the problems and the number of the project. */
export interface Coverage {
  findings: ({ feature: string } & Finding)[];
  problems: CoverageProblem[];
  project: ProjectCoverage | undefined;
}

/**
 * Compares the inventory of legacy entry points with the User stories of the Specs. Nothing is
 * stored and nothing is changed: a gap puts no mark on the Feature and blocks nothing.
 */
export function checkCoverage(
  inventory: Sources['specStore']['inventory'],
  features: readonly Feature[],
  parse: (text: string, link: string) => ReturnType<typeof parseArtifact>,
): Coverage {
  if (inventory === undefined) return { findings: [], problems: [], project: undefined };
  const problems: CoverageProblem[] = [];
  const report = (code: CoverageProblem['code'], artifact: string, link: string, message: string) =>
    problems.push({ code, severity: 'warning', artifact, message, link });

  const read = readInventory(
    parse(inventory.text, inventory.link),
    inventory.link,
    features,
    report,
  );
  // An inventory is provisional until a person has written a Confirmed by: line with a value.
  const provisional = read.confirmedBy === undefined;
  const traces = collectTraces(features, read.rows, report);
  const live = new Set(
    features.filter(({ status }) => status !== 'dropped').map(({ name }) => name),
  );
  reportCoveredByAnotherFeature(read.rows, traces, live, inventory.link, report);

  const contents = features
    .filter(({ name }) => live.has(name))
    .map((feature): { feature: string; content: FeatureCoverage } => ({
      feature: feature.name,
      content: findingOf(feature, read.rows, traces, provisional),
    }));
  return {
    findings: contents.map(({ feature, content }) => ({ feature, by: COVERAGE, content })),
    problems,
    project: projectOf(contents, read.rows, read, provisional),
  };
}
