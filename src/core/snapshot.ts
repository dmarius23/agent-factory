import type { Problem, TicketStatus } from '../conventions/index.js';
import type { TicketStatusProblem } from './ticket-status.js';

/** Where a Feature stands, worked out from its Questions, its Spec and its Tickets. */
export type FeatureStatus =
  | 'needs-info'
  | 'spec-in-progress'
  | 'spec-awaiting-approval'
  | 'breakdown-awaiting-approval';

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
 * The project snapshot: every Feature of a Project with its Feature status and every problem found
 * on the way, worked out from the facts of the sources at one moment. Nothing of it is stored.
 */
export interface ProjectSnapshot {
  /** The Features, in the order the Tracker gives them. */
  features: Feature[];
  /**
   * Every problem found on the way: those of the Features first, then of the Tickets, then of the
   * Questions, then of the work in git.
   */
  problems: (SnapshotProblem | TicketStatusProblem)[];
  /** The time the snapshot was built: the current time that was passed in, as ISO 8601 in UTC. */
  builtAt: string;
}
