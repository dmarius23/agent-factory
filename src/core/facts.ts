/**
 * The facts `core` asks of its sources, in terms that depend on no store. The Feature `stores`
 * supplies them from Jira, Confluence, GitHub, git and local files; the builder for invented
 * projects supplies them in memory.
 *
 * Text is passed on as it is written in the store: `core` reads IDs and lines out of it through
 * the parser of `conventions`. Every fact carries the link to the place it came from. Times are
 * written as ISO 8601 in UTC, such as `2026-12-01T09:00:00Z`.
 */

/** A person as a store names them. */
export interface PersonFacts {
  /** The name the store shows. */
  name: string;
  /** The account of the person in that store, which the Project configuration lists people by. */
  account: string;
}

/** What the Tracker says about one Feature. */
export interface FeatureFacts {
  /** The text of the Feature record, with its `Feature:` line and its `Depends on:` lines. */
  record: string;
  title: string;
  owner?: PersonFacts;
  /** Whether the Feature was dropped in the Tracker. */
  dropped: boolean;
  /** The Tracker's own name for the status of the Feature record. Left out when the Tracker has none. */
  status?: string;
  link: string;
}

/** What the Tracker says about one Ticket. */
export interface TicketFacts {
  /** The text of the Ticket, which opens with its Ticket ID and carries its `Traces to:` line. */
  text: string;
  title: string;
  /** The Tracker's own name for the status, which the Project configuration translates. */
  status: string;
  assignee?: PersonFacts;
  /** The links of the Tickets that block it. */
  blockedBy: string[];
  link: string;
}

/** What the Tracker says about one Question. */
export interface QuestionFacts {
  /** The text of the Question, which opens with its Question ID. */
  text: string;
  /** Whether the Question is open: it has no answer yet. */
  open: boolean;
  /** The answer, as the Tracker shows it. Left out while the Question is open or the Tracker shows none. */
  answer?: string;
  assignee?: PersonFacts;
  link: string;
}

/** What `core` asks of a Tracker. */
export interface TrackerFacts {
  features: FeatureFacts[];
  tickets: TicketFacts[];
  questions: QuestionFacts[];
}

/** What the Spec store says about the Spec of one Feature. A Feature without an entry has no Spec. */
export interface SpecFacts {
  /** The short name of the Feature the Spec belongs to. */
  feature: string;
  /** The text of the Spec, with its User stories and their `Traces to:` lines. */
  text: string;
  /** The current version, as the Spec store names it. */
  version: string;
  /**
   * Whether the Spec was extracted from a legacy system or written, as its `Source:` line says.
   * Left out when the Spec has no readable `Source:` line.
   */
  origin?: 'extracted' | 'written';
  editedAt: string;
  editedBy: PersonFacts;
  link: string;
}

/** The requirements list of the Project: the one place that declares its Requirements. */
export interface RequirementsListFacts {
  /** The text of the requirements list, which declares each Requirement by its ID, such as `REQ-12`. */
  text: string;
  link: string;
}

/** The inventory of the legacy entry points of the Project: one table, kept where the Specs are kept. */
export interface InventoryFacts {
  /**
   * The text of the inventory, with its table of entry points and its `Scanned:` and
   * `Confirmed by:` lines.
   */
  text: string;
  /** The current version, as the Spec store names it. */
  version: string;
  link: string;
}

/** What `core` asks of a Spec store. */
export interface SpecStoreFacts {
  specs: SpecFacts[];
  /** Left out when the Project has no inventory of legacy entry points. */
  inventory?: InventoryFacts;
  /** Left out when the Project has no requirements list. */
  requirements?: RequirementsListFacts;
}

/** A branch that is not merged into the default branch. */
export interface BranchFacts {
  name: string;
  link: string;
}

/** A commit: on the default branch, or not merged into it yet. */
export interface CommitFacts {
  /** The ID of the commit. Left out when the code does not say. */
  id?: string;
  message: string;
  /** Who made the commit. Left out when the code does not say. */
  author?: PersonFacts;
  /** When the commit was made. Left out when the code does not say. */
  date?: string;
  /**
   * The paths the commit touches, relative to the root of the repository. Left out when the code
   * does not say: the drift rule judges no commit without them.
   */
  paths?: string[];
  /** Whether the commit is a merge commit. Left out when it is not. */
  merge?: boolean;
  /**
   * The pull request that produced the commit. Left out when the code does not say, or when no
   * pull request did.
   */
  pullRequest?: { title: string; branch: string };
  onDefaultBranch: boolean;
  link: string;
}

/** An open pull request. */
export interface PullRequestFacts {
  title: string;
  reviewers: PersonFacts[];
  link: string;
}

/** What `core` asks of the code. Which Tickets the work cites is read from its text. */
export interface CodeFacts {
  unmergedBranches: BranchFacts[];
  /** The commits, the newest first, as `git log` gives them. */
  commits: CommitFacts[];
  /**
   * The baseline of drift: the ID of a commit of the default branch, in full or by its first
   * seven characters. Only commits after it are judged. Without it, every commit is.
   */
  driftSince?: string;
  openPullRequests: PullRequestFacts[];
  /**
   * The files on the default branch, relative to the root of the repository, in the order the code
   * gives them. Left out when the code does not say: no unowned code is listed then.
   */
  files?: string[];
  /**
   * The accepted-commits file as it stands on the default branch. Left out when the code does not
   * say or the Project has none: no commit is accepted then.
   */
  acceptedCommits?: AcceptedCommitsFacts;
}

/** The accepted-commits file: one line for each commit that a person cleared. */
export interface AcceptedCommitsFacts {
  /** The text of the file, read through the parser of `conventions`. */
  text: string;
  link: string;
}

/** That the Spec of a Feature was submitted for approval. */
export interface SpecSubmissionFacts {
  at: string;
  link: string;
}

/** One approval of the Spec of a Feature. */
export interface SpecApprovalFacts {
  by: PersonFacts;
  at: string;
  /** The version of the Spec that was approved, as the Spec store names it. */
  version: string;
  link: string;
}

/** One approval of the breakdown of a Feature into Tickets. */
export interface BreakdownApprovalFacts {
  by: PersonFacts;
  at: string;
  link: string;
}

/** The approvals of one Feature. A Feature without an entry was never submitted or approved. */
export interface FeatureApprovalFacts {
  /** The short name of the Feature. */
  feature: string;
  /** Left out when the Spec was never submitted. */
  specSubmitted?: SpecSubmissionFacts;
  specApprovals: SpecApprovalFacts[];
  breakdownApprovals: BreakdownApprovalFacts[];
}

/** What `core` asks about approvals. Which store they come from depends on the Project configuration. */
export interface ApprovalFacts {
  features: FeatureApprovalFacts[];
}

/** The sources of facts that `core` reads, by the name it gives them in the snapshot. */
export type SourceName = 'tracker' | 'spec-store' | 'approvals' | 'code';

/** Why a source could not be read: the five reasons a store reports. */
export type FailureReason =
  | 'no-network'
  | 'no-credentials'
  | 'not-allowed'
  | 'not-found'
  | 'limited';

/** A source that could not be read, and why. */
export interface UnreadableSource {
  source: SourceName;
  /** Which of the five reasons it is. Left out when a source did not say. */
  failure?: FailureReason;
  /** Says what went wrong, for the person who has to put it right. */
  reason: string;
}

/** The sources of facts of one Project, each with the facts that were read from it. */
export interface Sources {
  tracker: TrackerFacts;
  specStore: SpecStoreFacts;
  code: CodeFacts;
  approvals: ApprovalFacts;
  /**
   * The sources that could not be read. The facts of such a source are left empty, and `core`
   * works nothing out from them: what needs them is Unknown. Without it, every source was read.
   */
  unreadable?: UnreadableSource[];
}
