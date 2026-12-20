import type { Problem, SourceRepository, TicketStatus } from '../conventions/index.js';
import type { AcceptedCommit, AcceptedCommitProblem } from './accepted-commits.js';
import type { ApprovalProblem, BreakdownApproval, SpecApproval } from './approvals.js';
import type { CoverageProblem, ProjectCoverage } from './coverage-types.js';
import type { DependencyProblem, FeatureDependencies, UnmetDependency } from './dependencies.js';
import type { FailureReason, SourceName } from './facts.js';
import type { FeatureStatusProblem } from './feature-status.js';
import type { DriftBaselineProblem } from './drift.js';
import type { UnownedCode, UnownedCodeProblem } from './unowned-code.js';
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
  /** The name of the person the Ticket is assigned to. Left out when it is assigned to nobody. */
  assignee?: string;
  /** The open pull request whose title cites the Ticket. Left out while there is none. */
  pullRequest?: { title: string; link: string };
  /**
   * Whether the Ticket can start now: it is ready for an agent or for a person and every Ticket
   * that blocks it is done.
   */
  canStart: boolean;
  link: string;
}

/** One Question of a Feature in the project snapshot. */
export interface Question {
  /** The Question ID, such as `payments.Q2`. */
  id: string;
  /** Whether the Question has no answer yet. */
  open: boolean;
  /** The answer, as the Tracker shows it. Left out while the Question is open or the Tracker shows none. */
  answer?: string;
  /** The name of the person it is assigned to. Left out when it is assigned to nobody. */
  assignee?: string;
  link: string;
}

/** What the `Source:` line of a Spec says. */
export interface SpecSource {
  origin: 'written' | 'extracted';
  /** Each repository an extracted Spec was read from, with its commit and the paths that were read. */
  repositories: SourceRepository[];
  /** Each document an extracted Spec was read from. */
  documents: string[];
}

/** One Feature in the project snapshot. */
export interface Feature extends FeatureDependencies {
  /** The short name of the Feature, such as `payments`. */
  name: string;
  title: string;
  status: FeatureStatus;
  /** The owner of the Feature, as the Tracker names them. Left out while it names nobody. */
  owner?: { name: string; account?: string };
  /** The Spec of the Feature in its store, as it stands now. Left out while the Feature has no Spec. */
  spec?: { link: string; version: string; editedAt: string; editedBy: string };
  /**
   * Who has to act next, and whether the Feature waits on people, on agents or on nothing. For a
   * Blocked Feature that waits for other Features it is whoever acts next on those Features.
   */
  actsNext: NextActor;
  /** What the Feature waits for, each with who acts next on the Feature waited for. */
  waitsFor: (UnmetDependency & { actsNext: NextActor })[];
  /** The Tickets of the Feature, in the order the Tracker gives them. Empty while none exist yet. */
  tickets: Ticket[];
  /** The Questions of the Feature, in the order the Tracker gives them. */
  questions: Question[];
  /** How many of its Questions are open. The Feature status shows Needs info only before the Spec is approved; this count stays. */
  openQuestions: number;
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
  /**
   * Whether the Spec was extracted from legacy code and documents or written, and what it was
   * extracted from, as its `Source:` line says. Left out while the Feature has no Spec and while
   * its `Source:` line is missing or unreadable.
   */
  specSource?: SpecSource;
  /**
   * What other features of the extension found about the Feature, in the order they were given.
   * Left out while there are none.
   */
  findings?: Finding[];
  /**
   * Whether the Feature has a drift finding: a commit touched its Area without citing a Ticket of
   * it. A mark beside the Feature status, which it does not change, like Blocked.
   */
  drift: boolean;
  /**
   * The commits touching its Area that the accepted-commits file cleared for it, with their
   * Ticket or reason, in the order the code gives them. Left out while there are none.
   */
  acceptedCommits?: AcceptedCommit[];
  link: string;
}

/** A commit that the commit rule of drift exempts, with the reason. */
export interface ExemptCommit {
  /** The ID of the commit. */
  commit: string;
  message: string;
  /** The name of the author. Left out when the code does not say. */
  author?: string;
  /** When the commit was made. Left out when the code does not say. */
  date?: string;
  /**
   * Why it is exempt: it is a merge commit, its Conventional Commits type is exempt, or it
   * touches no file in the Area of any Feature.
   */
  reason: 'merge' | 'type' | 'outside-areas';
  /** The link of the commit. */
  link: string;
}

/**
 * A finding that another feature of the extension attaches to a Feature, such as coverage or
 * drift. `core` carries it and knows nothing of its content.
 */
export interface Finding {
  /** The feature that found it, such as `coverage`. */
  by: string;
  content: unknown;
}

/** Whether one source was read, and if not, why. */
export type SourceReading =
  | { source: SourceName; read: true }
  | { source: SourceName; read: false; reason: string; failure?: FailureReason };

/**
 * Something that is wrong in the project, in the one shape of the list of problems: a problem that
 * the parser of `conventions` found in the text of an artifact, or one that `core` found by its
 * own rules.
 */
export type ProjectProblem =
  | SnapshotProblem
  | TicketStatusProblem
  | ApprovalProblem
  | FeatureStatusProblem
  | SameIdProblem
  | TraceProblem
  | DependencyProblem
  | UnknownFeatureProblem
  | SpecSourceProblem
  | ExtractionProblem
  | CoverageProblem
  | UnownedCodeProblem
  | DriftBaselineProblem
  | AcceptedCommitProblem;

/**
 * The Spec of a Feature has no `Source:` line, so nobody can tell whether it was extracted or
 * written. The problems of a `Source:` line that is there are the parser's. Its artifact is the
 * short name of the Feature.
 */
export type SpecSourceProblem = RuleProblem<'spec-without-source-line'>;

/**
 * What is wrong with the `Evidence:`, `Open:` and `Decided by:` lines under the User stories of a
 * Spec. Its artifact is the User story, cited as `payments/S3`.
 */
export type ExtractionProblem = RuleProblem<
  | 'extracted-user-story-without-evidence'
  | 'user-story-names-unknown-question'
  | 'user-story-names-question-of-another-feature'
  | 'user-story-open-on-answered-question'
>;

/** A Ticket or a Question whose ID names a Feature that the project does not have. Its artifact is that ID. */
export type UnknownFeatureProblem = RuleProblem<
  'ticket-of-unknown-feature' | 'question-of-unknown-feature'
>;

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
   * Every problem found on the way, in one list: the errors first, then the warnings. Within each,
   * in the order they were found: those of the text of the Features first, then of the Tickets,
   * of the Questions, of the requirements list and of the Specs, then those of the Ticket statuses,
   * then those of the approvals and of an approved breakdown with no Tickets, Feature by Feature,
   * then those of the work in git, then those of the links between the artifacts, then those of the dependencies between Features.
   * Each has a stable code, a severity, a message that says how to fix it and a link. Those of
   * `core` have the artifact as well; those of the parser are passed on unchanged and say where in
   * the text they are.
   */
  problems: ProjectProblem[];
  /**
   * The Requirements that the requirements list declares, in its order, each with the User stories
   * that trace to it, those of a Dropped Feature among them.
   */
  requirements: Requirement[];
  /** The legacy entry points that User stories trace to, each with those User stories. */
  legacyEntryPoints: SnapshotLegacyEntryPoint[];
  /**
   * What the coverage check finds about the project as a whole. Left out when the project has no
   * inventory of legacy entry points.
   */
  coverage?: ProjectCoverage;
  /**
   * The files on the default branch that lie in no Area and match no ignored path. A warning for
   * the project: it puts no Drift mark on any Feature. Left out when there are none, and when the
   * code does not list its files.
   */
  unownedCode?: UnownedCode;
  /** The commits of the code, in the order the code gives them, each with the Tickets it cites. */
  commits: Commit[];
  /**
   * The commits on the default branch after the baseline that the commit rule exempts, in the
   * order the code gives them, so that the exemptions can be checked. Empty while no commit is.
   */
  exemptCommits: ExemptCommit[];
  /** How many of the Features carry a Drift mark. Dropped Features are not counted. */
  driftedFeatures: number;
  /** How many of the Features wait on people, on agents and on nothing. Dropped Features and Features with an Unknown status are not counted. */
  waitingOn: { people: number; agents: number; nothing: number };
  /**
   * How many Features have an Unknown Feature status. They are in none of the counts of
   * `waitingOn`: nobody can say whom they wait on.
   */
  unknownFeatures: number;
  /** Which sources were read, and for each that was not, why. Always the four, in a fixed order. */
  sources: SourceReading[];
  /** The time the snapshot was built: the current time that was passed in, as ISO 8601 in UTC. */
  builtAt: string;
}
