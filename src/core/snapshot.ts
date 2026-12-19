import type { Problem, TicketStatus } from '../conventions/index.js';
import type { ApprovalProblem, BreakdownApproval, SpecApproval } from './approvals.js';
import type { DependencyProblem, FeatureDependencies, UnmetDependency } from './dependencies.js';
import type { FeatureStatusProblem } from './feature-status.js';
import type { SameIdProblem } from './same-id.js';
import type { TicketStatusProblem } from './ticket-status.js';
import type { NextActor } from './who-acts-next.js';
import type {
  Commit,
  Requirement,
  SnapshotLegacyEntryPoint,
  SnapshotUserStory,
  TicketLinks,
  TraceProblem,
} from './trace-links.js';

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

/**
 * One Ticket in the project snapshot, with its links: the User stories it traces to, the commits
 * that cite it and the Tickets that block it.
 */
export interface Ticket extends TicketLinks {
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
export interface Feature extends FeatureDependencies {
  /** The short name of the Feature, such as `payments`. */
  name: string;
  title: string;
  status: FeatureStatus;
  /**
   * Who has to act next, and whether the Feature waits on people, on agents or on nothing. For a
   * Blocked Feature that waits for other Features it is whoever acts next on those Features.
   */
  actsNext: NextActor;
  /** What the Feature waits for, each with who acts next on the Feature waited for. */
  waitsFor: (UnmetDependency & { actsNext: NextActor })[];
  /** The Tickets of the Feature, in the order the Tracker gives them. Empty while none exist yet. */
  tickets: Ticket[];
  /** How many of its Tickets are done. */
  ticketsDone: number;
  /** How many Tickets it has, not counting those closed as wontfix. */
  ticketsTotal: number;
  /** The User stories of the Spec of the Feature, in the order the Spec gives them. Empty while it has no Spec. */
  userStories: SnapshotUserStory[];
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
 * of `conventions`: in the Ticket status of a Ticket, in the approvals of a Feature, or in the
 * links between the artifacts.
 */
export interface RuleProblem<Code extends string> {
  /** Stable across versions, so that callers can filter and count by it. */
  code: Code;
  severity: 'error' | 'warning';
  /**
   * The artifact the problem is about, by its ID: the Ticket ID of a Ticket, the short name of a
   * Feature, a User story as it is cited from outside its Spec.
   */
  artifact: string;
  /** Says what is wrong and how to fix it. */
  message: string;
  /** Where to look: the link of the artifact in its store, of the approval, or of the commit. */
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
   * count over the Features leaves them out. Their artifacts still exist, so their Tickets and
   * User stories keep their links.
   */
  droppedFeatures: Feature[];
  /**
   * Every problem found on the way: those of the text of the Features first, then of the Tickets,
   * of the Questions, of the requirements list and of the Specs, then those of the Ticket statuses,
   * then those of the approvals and of an approved breakdown with no Tickets, Feature by Feature,
   * then those of the work in git, then those of the links between the artifacts, then those of the dependencies between Features.
   */
  problems: (
    | SnapshotProblem
    | TicketStatusProblem
    | ApprovalProblem
    | FeatureStatusProblem
    | SameIdProblem
    | TraceProblem
    | DependencyProblem
  )[];
  /**
   * The Requirements that the requirements list declares, in its order, each with the User stories
   * that trace to it, those of a Dropped Feature among them.
   */
  requirements: Requirement[];
  /** The legacy entry points that User stories trace to, each with those User stories. */
  legacyEntryPoints: SnapshotLegacyEntryPoint[];
  /** The commits of the code, in the order the code gives them, each with the Tickets it cites. */
  commits: Commit[];
  /** How many of the Features wait on people, on agents and on nothing. Dropped Features are not counted. */
  waitingOn: { people: number; agents: number; nothing: number };
  /** The time the snapshot was built: the current time that was passed in, as ISO 8601 in UTC. */
  builtAt: string;
}
