import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import type { InventedSpec, InventedTicket } from '../../core/index.js';
import type { SnapshotAnswer } from '../operations/snapshot.js';
import { shopAnswer } from './fixed-snapshots.js';

const NOW = new Date('2026-12-01T10:00:00Z');

/** How far the Spec of each Feature has come, in turn, so that every column of the board has Features. */
const SPECS: readonly InventedSpec[] = [
  'none',
  'written',
  'submitted',
  'approved',
  'approved-again',
];
/** One Ticket of each Ticket status that git decides, in turn. */
const TICKETS: readonly InventedTicket[] = [
  { status: 'Draft' },
  { status: 'Ready for agent' },
  { work: ['unmerged-branch'] },
  { work: ['open-pull-request'] },
  { work: ['commit-on-default-branch'] },
];

export const LARGE_FEATURES = 400;
export const TICKETS_PER_FEATURE = 8;

/**
 * A fixed project of several hundred Features and a few thousand Tickets, for the tests of scale.
 * The same on every call: Feature `feature-007` is always the same Feature. Each Feature after the
 * first depends on the one before it (every fifth), and each has the same number of Tickets in
 * turn of every Ticket status.
 */
export function largeAnswer(
  features = LARGE_FEATURES,
  ticketsPerFeature = TICKETS_PER_FEATURE,
): Extract<SnapshotAnswer, { ok: true }> {
  let project = inventProject();
  for (let index = 0; index < features; index++) {
    const name = `feature-${String(index).padStart(3, '0')}`;
    project = project.feature(name, {
      title: `Feature number ${index}`,
      spec: SPECS[index % SPECS.length] ?? 'none',
      ...(index % 5 === 4
        ? { dependsOn: [`feature-${String(index - 1).padStart(3, '0')}@shipped`] }
        : {}),
      ...(SPECS[index % SPECS.length] === 'approved-again'
        ? { breakdown: 'approved' as const }
        : {}),
      tickets: Array.from(
        { length: ticketsPerFeature },
        (_, ticket) => TICKETS[(index + ticket) % TICKETS.length] ?? {},
      ),
    });
  }
  return shopAnswer('1.2.3', {
    mark: 'mark-large',
    snapshot: buildProjectSnapshot({ ...project.build(), now: NOW }),
  });
}
