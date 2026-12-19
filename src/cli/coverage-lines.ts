import type { CoverageFinding, Feature, FeatureCoverage, ProjectSnapshot } from '../core/index.js';

const plural = (n: number, noun: string, many = `${noun}s`) => `${n} ${n === 1 ? noun : many}`;
const provisional = (is: boolean) => (is ? ', provisional' : '');

/** The coverage finding of a Feature, when it has one: a Feature has none in a project without an inventory. */
export function coverageOf(feature: Feature): FeatureCoverage | undefined {
  return feature.findings?.find(({ by }) => by === 'coverage')?.content as
    | FeatureCoverage
    | undefined;
}

/** The one line that shows the coverage of a Feature: its numbers, Unknown or Not applicable. Nothing for a project without an inventory. */
export function coverageLines(feature: Feature): string[] {
  const content = coverageOf(feature);
  if (content === undefined) return [];
  if (content.state === 'unknown') {
    return [
      `  Coverage: Unknown (no entry points assigned to it)${provisional(content.provisional)}`,
    ];
  }
  if (content.state === 'not-applicable') {
    return [`  Coverage: Not applicable${provisional(content.provisional)}`];
  }
  const { covered, inDraft, retired, gaps, total, percent } = content as CoverageFinding;
  const parts = [
    `${covered} of ${total} entry points covered`,
    ...(inDraft > 0 ? [`${inDraft} in draft`] : []),
    ...(retired > 0 ? [`${retired} retired`] : []),
    plural(gaps, 'gap'),
  ];
  return [`  Coverage: ${parts.join(', ')} (${percent}%)${provisional(content.provisional)}`];
}

/**
 * The coverage of the project: its number with the Features it leaves out and the entry points
 * that no Feature has. A project without an inventory has no coverage to show: it is Not applicable there, and nothing is printed.
 */
export function projectCoverageLines({ coverage }: ProjectSnapshot): string[] {
  if (coverage === undefined) return [];
  const { covered, retired, total, percent, unknownFeatures, unassigned } = coverage;
  const number =
    percent === undefined
      ? 'no entry points assigned to a Feature'
      : `${covered + retired} of ${total} entry points covered or retired (${percent}%)`;
  return [
    `Coverage of the project: ${number}${provisional(coverage.provisional)}`,
    ...(unknownFeatures.length > 0 ? [`  Left out, Unknown: ${unknownFeatures.join(', ')}`] : []),
    ...(unassigned.count > 0
      ? [`  Not assigned to a Feature: ${plural(unassigned.count, 'entry point')}`]
      : []),
  ];
}
