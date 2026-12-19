import type { Feature } from '../core/index.js';

/**
 * The approvals of one Feature, one line for its Spec and one for its breakdown: who approved and
 * when, and for the Spec which version and whether it was edited since.
 */
export function approvalLines(feature: Feature): string[] {
  const spec = feature.specApproval;
  const breakdown = feature.breakdownApproval;
  return [
    spec === undefined
      ? '  Spec: not approved'
      : `  Spec: version ${spec.version} approved by ${spec.by.name} on ${timeOf(spec.at)}${spec.ofCurrentVersion ? '' : ', edited since'}`,
    breakdown === undefined
      ? '  Breakdown: not approved'
      : `  Breakdown: approved by ${breakdown.by.name} on ${timeOf(breakdown.at)}`,
  ];
}

/** A time as people read it, to the minute and in UTC: `2026-12-03 at 09:00 UTC`. A time that cannot be read stays as it is written. */
function timeOf(at: string): string {
  if (Number.isNaN(Date.parse(at))) return at;
  const written = new Date(at).toISOString();
  return `${written.slice(0, 10)} at ${written.slice(11, 16)} UTC`;
}
