import type { Feature, ProjectSnapshot } from '../../core/index.js';

/** One change that the local program saw between two snapshots. */
export type FeedEntry = { at: string; feature: string; text: string } & (
  | { kind: 'ticket-status'; ticket: string; from: string; to: string }
  | { kind: 'spec-approved' }
  | { kind: 'feature-blocked' }
);

/** The most entries the feed keeps: the oldest go first. The feed lives in memory only. */
export const FEED_LIMIT = 200;

const approvedVersion = (feature: Feature): string | undefined =>
  feature.specApproval?.ofCurrentVersion === true ? feature.specApproval.version : undefined;

/**
 * What changed from one snapshot to the next: a Ticket changed status, a Spec was approved, a
 * Feature became Blocked. A Feature or a Ticket that is new is not a change, and the feed says
 * nothing when a Feature stops being Blocked.
 */
export function diffSnapshots(
  before: ProjectSnapshot,
  after: ProjectSnapshot,
  at: string,
): FeedEntry[] {
  const earlier = new Map(before.features.map((feature) => [feature.name, feature]));
  const entries: FeedEntry[] = [];
  for (const feature of after.features) {
    const was = earlier.get(feature.name);
    if (was === undefined) continue;
    const tickets = new Map(was.tickets.map((ticket) => [ticket.id, ticket]));
    for (const ticket of feature.tickets) {
      const from = tickets.get(ticket.id)?.status;
      if (from === undefined || from === ticket.status) continue;
      entries.push({
        kind: 'ticket-status',
        at,
        feature: feature.name,
        ticket: ticket.id,
        from,
        to: ticket.status,
        text: `${ticket.id} changed from ${from} to ${ticket.status}`,
      });
    }
    const approved = approvedVersion(feature);
    if (approved !== undefined && approved !== approvedVersion(was)) {
      entries.push({
        kind: 'spec-approved',
        at,
        feature: feature.name,
        text: `The Spec of ${feature.name} was approved by ${feature.specApproval?.by.name ?? 'Unknown'}`,
      });
    }
    if (feature.blocked && !was.blocked) {
      entries.push({
        kind: 'feature-blocked',
        at,
        feature: feature.name,
        text: `${feature.name} became Blocked`,
      });
    }
  }
  return entries;
}
