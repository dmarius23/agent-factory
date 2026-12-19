import type { DriftView, ListedFinding } from './drift-view.js';
import { DRIFT_NOT_SET_UP } from './drift-view.js';

/** A drift finding as a line of the list of problems: its artifact, message and link. */
export function findingAsProblem(finding: ListedFinding): {
  severity: 'warning';
  artifact: string;
  message: string;
  link: string;
} {
  if (finding.kind === 'spec-without-area') {
    return {
      severity: 'warning',
      artifact: finding.feature,
      message: `The Spec of ${finding.feature} is approved and has no Area, so no commit can be matched to it. ${finding.clear}`,
      link: finding.spec,
    };
  }
  const by = finding.author === undefined ? '' : ` by ${finding.author}`;
  const on = finding.date === undefined ? '' : ` on ${finding.date.slice(0, 10)}`;
  return {
    severity: 'warning',
    artifact: finding.feature,
    message: `commit ${finding.commit} "${finding.message}"${by}${on} touches ${finding.files.join(', ')} and cites no Ticket of ${finding.feature}. ${finding.clear}`,
    link: finding.link,
  };
}

const REASONS = {
  merge: 'it is a merge commit',
  type: 'its type is exempt',
  'outside-areas': 'it touches no Area',
} as const;

/**
 * The lines that `check` prints after the problems about drift: the accepted commits, the exempt
 * commits, the unowned code, and for a project without a drift file, the line that says so.
 */
export function driftLines(drift: DriftView): string[] {
  if (!drift.setUp) return ['', DRIFT_NOT_SET_UP];
  return [
    ...(drift.acceptedCommits.length === 0
      ? []
      : [
          '',
          'Accepted commits:',
          ...drift.acceptedCommits.map(
            ({ feature, commit, message, ticket, reason }) =>
              `  ${feature}: ${commit} "${message}" ${ticket === undefined ? `needs no Ticket: ${reason ?? ''}` : `belongs to ${ticket}`}`,
          ),
        ]),
    ...(drift.exemptCommits.length === 0
      ? []
      : [
          '',
          'Exempt commits, which need no Ticket:',
          ...drift.exemptCommits.map(
            ({ commit, message, reason }) => `  ${commit} "${message}": ${REASONS[reason]}`,
          ),
        ]),
    ...(drift.unownedCode === undefined
      ? []
      : ['', 'Unowned code:', ...drift.unownedCode.files.map((file) => `  ${file}`)]),
  ];
}
