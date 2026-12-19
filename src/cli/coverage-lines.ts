import type { Feature, FeatureCoverage } from '../core/index.js';

/** How many entry points of the Feature are covered and how many are gaps. Nothing for a Feature that has no entry points. How Unknown and Not applicable are shown belongs to the Ticket that shows coverage in the terminal. */
export function coverageLines(feature: Feature): string[] {
  const finding = feature.findings?.find(({ by }) => by === 'coverage');
  const content = finding?.content as FeatureCoverage | undefined;
  if (content?.state !== 'counted') return [];
  const { covered, gaps, total } = content;
  return [
    `  Coverage: ${covered} of ${total} entry points covered, ${gaps} ${gaps === 1 ? 'gap' : 'gaps'}`,
  ];
}
