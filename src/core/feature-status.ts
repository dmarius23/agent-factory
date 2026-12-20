import type { BreakdownApproval } from './approvals.js';
import type { TicketStatus } from '../conventions/index.js';
import type { FeatureStatus, RuleProblem, Ticket } from './snapshot.js';

/** The name of each Feature status as people read it, in the words of the glossary. */
export const FEATURE_STATUS_NAMES: Readonly<Record<FeatureStatus, string>> = {
  'needs-info': 'Needs info',
  'spec-in-progress': 'Spec in progress',
  'spec-awaiting-approval': 'Spec awaiting approval',
  'breakdown-awaiting-approval': 'Breakdown awaiting approval',
  ready: 'Ready',
  'in-build': 'In build',
  'in-review': 'In review',
  shipped: 'Shipped',
  dropped: 'Dropped',
  unknown: 'Unknown',
};

/** What the Feature status of one Feature is worked out from. */
interface FeatureStanding {
  /** Whether the Tracker marks the Feature as dropped. */
  dropped: boolean;
  /** Whether a Question of the Feature is open. */
  questionOpen: boolean;
  specExists: boolean;
  specSubmitted: boolean;
  /** Whether the current version of the Spec is approved. */
  specApproved: boolean;
  breakdownApproved: boolean;
  /** The Ticket status of each Ticket of the Feature. */
  ticketStatuses: readonly Ticket['status'][];
}

/**
 * The Feature status: the first row of the table in the Spec of `core` that applies. Tickets
 * closed as wontfix are ignored in every row that looks at the Tickets. Those rows cannot be told
 * apart while the Ticket status of a Ticket is Unknown, so the Feature status is Unknown then.
 */
export function featureStatusOf(standing: FeatureStanding): FeatureStatus {
  if (standing.dropped) return 'dropped';
  if (!standing.specApproved && standing.questionOpen) return 'needs-info';
  if (!standing.specExists || !standing.specSubmitted) return 'spec-in-progress';
  if (!standing.specApproved) return 'spec-awaiting-approval';
  if (!standing.breakdownApproved) return 'breakdown-awaiting-approval';
  const counted = standing.ticketStatuses.filter((status) => status !== 'wontfix');
  if (counted.includes('unknown')) return 'unknown';
  if (counted.length > 0 && counted.every((status) => status === 'done')) return 'shipped';
  if (!counted.some(hasStarted)) return 'ready';
  if (counted.every((status) => status === 'done' || status === 'in-review')) return 'in-review';
  return 'in-build';
}

/** Whether work on a Ticket with this Ticket status has started: git shows it in build, in review or done. */
function hasStarted(status: Ticket['status']): boolean {
  return status === 'in-build' || status === 'in-review' || status === 'done';
}

/** How many Tickets of a Feature are done, and out of how many. Tickets closed as wontfix are not counted. */
export function ticketsDoneOf(statuses: readonly Ticket['status'][]): {
  ticketsDone: number;
  ticketsTotal: number;
} {
  return {
    ticketsDone: statuses.filter((status) => status === 'done').length,
    ticketsTotal: statuses.filter((status) => status !== 'wontfix').length,
  };
}

/**
 * Something that is wrong with what the Feature status of one Feature is worked out from. Its
 * artifact is the short name of the Feature, its link the link of the approval of the breakdown.
 */
export type FeatureStatusProblem = RuleProblem<
  'approved-breakdown-has-no-tickets' | 'epic-status-differs-from-git'
>;

/**
 * The problem of a breakdown that is approved and has no Tickets: the approval is about nothing. A
 * Dropped Feature has none, since nothing of it is built any more.
 */
export function approvedBreakdownProblems(input: {
  /** The short name of the Feature. */
  feature: string;
  dropped: boolean;
  breakdownApproval: BreakdownApproval | undefined;
  tickets: readonly Ticket[];
}): FeatureStatusProblem[] {
  const { feature, breakdownApproval } = input;
  if (input.dropped || breakdownApproval === undefined || input.tickets.length > 0) return [];
  return [
    {
      code: 'approved-breakdown-has-no-tickets',
      severity: 'error',
      artifact: feature,
      message: `The breakdown of "${feature}" is approved, but the Feature has no Tickets, so there is nothing to build. Create the Tickets of "${feature}" in the Tracker and have the breakdown approved again.`,
      link: breakdownApproval.link,
    },
  ];
}

/**
 * The problem of a Feature record that the Tracker leaves behind what git shows: the Feature is in
 * build, in review or shipped, and the Tracker still names the status of an earlier stage. The
 * Tracker names the stages with the names of the Ticket statuses, apart from Ready, which is the
 * name of the approved breakdown. A status that is none of these is left alone, and so is a
 * Tracker that is ahead of git.
 */
export function epicStatusProblems(input: {
  /** The short name of the Feature. */
  feature: string;
  status: FeatureStatus;
  /** The Tracker's own name for the status of the Feature record, when it has one. */
  trackerStatus: string | undefined;
  /** The name of the status of an approved breakdown, such as Ready. */
  breakdownApproved: string | undefined;
  ticketStatusNames: Record<TicketStatus, string> | undefined;
  link: string;
}): FeatureStatusProblem[] {
  const { feature, status, trackerStatus, breakdownApproved, ticketStatusNames } = input;
  if (trackerStatus === undefined || breakdownApproved === undefined) return [];
  if (ticketStatusNames === undefined) return [];
  const expected = { 'in-build': 'in-build', 'in-review': 'in-review', shipped: 'done' } as const;
  if (status !== 'in-build' && status !== 'in-review' && status !== 'shipped') return [];
  const target = ticketStatusNames[expected[status]];
  const stages = [
    breakdownApproved,
    ticketStatusNames['in-build'],
    ticketStatusNames['in-review'],
    ticketStatusNames.done,
  ];
  const at = stages.indexOf(trackerStatus);
  if (at < 0 || at >= stages.lastIndexOf(target)) return [];
  return [
    {
      code: 'epic-status-differs-from-git',
      severity: 'warning',
      artifact: feature,
      message: `The Tracker says that the record of "${feature}" is "${trackerStatus}", but git shows the Feature ${FEATURE_STATUS_NAMES[status].toLowerCase()}. Move the record to "${target}" in the Tracker, or run agent-factory sync.`,
      link: input.link,
    },
  ];
}
