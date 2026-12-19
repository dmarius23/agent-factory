import { readCoverage } from '../core/index.js';
import type { Feature, ProjectSnapshot } from '../core/index.js';

const plural = (n: number, noun: string, many = `${noun}s`) => `${n} ${n === 1 ? noun : many}`;
const provisional = (is: boolean) => (is ? ', provisional' : '');

/** The one line that shows the coverage of a Feature: its numbers, Unknown or Not applicable. Nothing for a project without an inventory. */
export function coverageLines(feature: Feature): string[] {
  const content = readCoverage(feature);
  if (content === undefined) return [];
  if (content.state !== 'counted') {
    return [
      content.state === 'unknown'
        ? `  Coverage: Unknown (no entry points assigned to it)${provisional(content.provisional)}`
        : `  Coverage: Not applicable${provisional(content.provisional)}`,
    ];
  }
  const { covered, inDraft, retired, gaps, total, percent } = content;
  const parts = [
    `${covered + retired} of ${total} entry points covered or retired`,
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
