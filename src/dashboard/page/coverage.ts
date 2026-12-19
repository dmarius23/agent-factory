import { readCoverage } from '../../core/index.js';
import type { CoverageFinding, Feature, ProjectCoverage } from '../../core/index.js';

/** What a person reads for a percentage. A provisional result says so. */
export function percentText(percent: number, provisional: boolean): string {
  return `${percent}%${provisional ? ' (provisional)' : ''}`;
}

/** The legacy coverage of the project for the summary. Nothing when the project has no inventory. */
export function projectCoverageText(coverage: ProjectCoverage | undefined): string | undefined {
  if (coverage === undefined) return undefined;
  return coverage.percent === undefined
    ? 'no entry points assigned'
    : percentText(coverage.percent, coverage.provisional);
}

/**
 * The legacy coverage of a Feature for its card: a percentage, or Unknown. Nothing where coverage
 * does not apply, and in a project without an inventory.
 */
export function cardCoverageText(feature: Feature): string | undefined {
  const finding = readCoverage(feature);
  if (finding === undefined || finding.state === 'not-applicable') return undefined;
  const provisional = finding.provisional ? ' (provisional)' : '';
  return finding.state === 'counted'
    ? percentText(finding.percent, finding.provisional)
    : `Unknown${provisional}`;
}

/** The finding of a Feature when it has entry points, with their counts. */
export function countedCoverage(feature: Feature): CoverageFinding | undefined {
  const finding = readCoverage(feature);
  return finding?.state === 'counted' ? finding : undefined;
}
