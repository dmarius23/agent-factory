import type { Problem, TicketStatus } from '../conventions/index.js';
import type { ApprovalProblem, BreakdownApproval, SpecApproval } from './approvals.js';
import type { FeatureStatusProblem } from './feature-status.js';
import type { TicketStatusProblem } from './ticket-status.js';

/**
 * Where a Feature stands, worked out from its Questions, its Spec and its Tickets. Unknown when a
 * fact that its row needs is missing: it is never a guess.
 */
export type FeatureStatus =
  | 'needs-info'
  | 'spec-in-progress'
  | 'spec-awaiting-approval'
  | 'breakdown-awaiting-approval'
  | 'ready'
  | 'in-build'
  | 'in-review'
  | 'shipped'
  | 'dropped'
  | 'unknown';

/** One Ticket in the project snapshot. */
export interface Ticket {
  /** The Ticket ID, such as `payments.T3`. */
  id: string;
  title: string;
  /**
   * The Ticket status, worked out from the Tracker and from the work in git that cites the Ticket.
   * Unknown when it cannot be worked out from the facts: it is never a guess.
   */
  status: TicketStatus | 'unknown';
  link: string;
}

/** One Feature in the project snapshot. */
export interface Feature {
  /** The short name of the Feature, such as `payments`. */
  name: string;
  title: string;
  status: FeatureStatus;
  /** The Tickets of the Feature, in the order the Tracker gives them. Empty while none exist yet. */
  tickets: Ticket[];
  /** How many of its Tickets are done. */
  ticketsDone: number;
  /** How many Tickets it has, not counting those closed as wontfix. */
  ticketsTotal: number;
  /**
   * The approval of the current version of the Spec. When the Spec was edited after its last
   * approval, that last approval, which says which version was approved. Left out while the Spec
   * was never approved.
   */
  specApproval?: SpecApproval;
  /**
   * The latest approval of the breakdown. It stays valid when the Spec is edited and approved
   * again. Left out while the breakdown was never approved.
   */
  breakdownApproval?: BreakdownApproval;
  link: string;
}

/**
 * Something that is wrong in the project. A problem that the parser of `conventions` found in the
 * text of an artifact is passed on unchanged, with the link of that artifact.
 */
export interface SnapshotProblem extends Problem {
  /** The link of the artifact the problem was found on. */
  link: string;
}

/**
 * Something that is wrong in the project and that `core` found by its own rules, not the parser
 * of `conventions`: in the Ticket status of a Ticket, or in the approvals of a Feature.
 */
export interface RuleProblem<Code extends string> {
  /** Stable across versions, so that callers can filter and count by it. */
  code: Code;
  severity: 'error' | 'warning';
  /** The artifact the problem is about: the Ticket ID of a Ticket, or the short name of a Feature. */
  artifact: string;
  /** Says what is wrong and how to fix it. */
  message: string;
  /** Where to look: the link of the Ticket in the Tracker, or the link of the approval. */
  link: string;
}

/**
 * The project snapshot: every Feature of a Project with its Feature status and every problem found
 * on the way, worked out from the facts of the sources at one moment. Nothing of it is stored.
 */
export interface ProjectSnapshot {
  /** The Features, in the order the Tracker gives them. A Dropped Feature is not among them. */
  features: Feature[];
  /**
   * The Dropped Features, in the order the Tracker gives them. They are listed apart so that every
   * count over the Features leaves them out.
   */
  droppedFeatures: Feature[];
  /**
   * Every problem found on the way: those of the text of the Features first, then of the Tickets,
   * then of the Questions, then those of the approvals and of an approved breakdown with no
   * Tickets, Feature by Feature, then those of the work in git.
   */
  problems: (SnapshotProblem | TicketStatusProblem | ApprovalProblem | FeatureStatusProblem)[];
  /** The time the snapshot was built: the current time that was passed in, as ISO 8601 in UTC. */
  builtAt: string;
}
