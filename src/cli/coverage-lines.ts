import type { CoverageFinding, Feature } from '../core/index.js';

/** How many entry points of the Feature are covered and how many are gaps. Nothing for a Feature that has no entry points. */
export function coverageLines(feature: Feature): string[] {
  const finding = feature.findings?.find(({ by }) => by === 'coverage');
  if (finding === undefined) return [];
  const { covered, gaps, total } = finding.content as CoverageFinding;
  return [
    `  Coverage: ${covered} of ${total} entry points covered, ${gaps} ${gaps === 1 ? 'gap' : 'gaps'}`,
  ];
}
