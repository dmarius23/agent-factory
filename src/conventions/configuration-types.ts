import type { Problem } from './types.js';

/** The files in `docs/agents/` that carry the Project configuration, as paths from the root of the repository. */
export type ConfigurationFile =
  | 'docs/agents/issue-tracker.md'
  | 'docs/agents/triage-labels.md'
  | 'docs/agents/agent-factory.md'
  | 'docs/agents/drift.md';

/** The text of each file that carries the Project configuration. The caller reads the files. */
export interface ProjectConfigurationFiles {
  /** `docs/agents/issue-tracker.md`, which the framework's setup wrote: the Tracker, the Spec store and the code. */
  issueTracker: string;
  /** `docs/agents/triage-labels.md`, which the framework's setup wrote: the Tracker's names for the Ticket statuses. */
  triageLabels: string;
  /** `docs/agents/agent-factory.md`, the file of the extension: the approvers and who may move a Ticket. */
  agentFactory: string;
  /**
   * `docs/agents/drift.md`, the file of the drift checks: the baseline, the exempt commit types,
   * the ignored paths and the accepted-commits file. Left out by a project without it: drift is
   * then not set up.
   */
  drift?: string;
}

/** The commit types that are exempt from the commit rule unless the drift file lists others. */
export const DEFAULT_EXEMPT_COMMIT_TYPES: readonly string[] = ['chore', 'ci', 'build', 'style'];

/** How often the dashboard refreshes from the stores unless the Project configuration says another interval. */
export const DEFAULT_REFRESH_INTERVAL_SECONDS = 20;
export const MIN_REFRESH_INTERVAL_SECONDS = 5;
export const MAX_REFRESH_INTERVAL_SECONDS = 86_400;

/** The file of the accepted commits unless the drift file names another path. */
export const DEFAULT_ACCEPTED_COMMITS_FILE = 'docs/agents/accepted-commits.md';

/** What `docs/agents/drift.md` configures, with the defaults filled in. */
export interface DriftConfiguration {
  /** The baseline: a commit of the default branch. Only commits after it are judged. */
  since: string;
  /** The Conventional Commits types that need no Ticket. */
  exemptTypes: string[];
  /** Path patterns of files that never belong to a Feature. */
  ignoredPaths: string[];
  /** The path of the accepted-commits file, relative to the root of the repository. */
  acceptedCommitsFile: string;
}

/** Where a Project keeps its Features, Tickets and Questions. */
export type Tracker =
  | {
      kind: 'jira';
      /** The address of the Jira site, such as `example.atlassian.net`. */
      site: string;
      /** The key of the Jira project, such as `AF`. */
      project: string;
      /** The names of the Epic statuses that carry the approvals. Left out when the Project configuration does not name them. */
      epicStatuses?: EpicStatusNames;
    }
  | {
      kind: 'github-issues';
      /** The repository whose issues are the Tracker, as owner and name, such as `acme/shop`. */
      repository: string;
    }
  | {
      kind: 'local-markdown';
      /** The folder with one folder per Feature, as the framework lays it out, such as `.scratch`. */
      folder: string;
    };

/**
 * The names a Jira project uses for the Epic statuses that carry the approvals. The Tracker reads
 * the history of an Epic to find who moved it into each of them, and when.
 */
export interface EpicStatusNames {
  /** The Spec was submitted and awaits approval. */
  specAwaitingApproval: string;
  /** The Spec was approved. */
  specApproved: string;
  /** The breakdown into Tickets was approved. */
  breakdownApproved: string;
  /** The Feature was dropped. */
  dropped: string;
}

/** The names the Tracker uses for the statuses of a Question. */
export interface QuestionStatusNames {
  /** The Question has no answer yet. */
  open: string;
  /** The Question has an answer, which nobody closed yet. */
  answered: string;
  /** The Question is closed. */
  closed: string;
}

/** The page of the inventory that `/setup-agent-factory` proposes for a Confluence Spec store. */
export const DEFAULT_INVENTORY_PAGE = 'Legacy system';

/** The file of the inventory that `/setup-agent-factory` proposes for a repository-files Spec store. */
export const DEFAULT_INVENTORY_FILE = 'legacy/entry-points.md';

/** Where a Project keeps its Specs and its list of Requirements. */
export type SpecStore =
  | {
      kind: 'confluence';
      /** The address of the Confluence site, such as `example.atlassian.net`. */
      site: string;
      /** The key of the space. */
      space: string;
      /** The ID of the page under which the Specs are, one page per Feature. */
      parentPage: string;
      /** The ID of the page with the list of Requirements, when the Project has one. */
      requirementsPage?: string;
      /**
       * The title of the page of the space with the inventory of legacy entry points, such as
       * `Legacy system`. Left out when the Project replaces no legacy system: coverage is then off.
       */
      inventoryPage?: string;
    }
  | {
      kind: 'repository-files';
      /** The folder with the Specs, one markdown file per Feature, such as `docs/specs`. */
      folder: string;
      /** The file with the list of Requirements, when the Project has one. */
      requirementsFile?: string;
      /**
       * The file with the inventory of legacy entry points, such as `legacy/entry-points.md`. Left
       * out when the Project replaces no legacy system: coverage is then off.
       */
      inventoryFile?: string;
    };

/** Where a Project keeps its code. */
export interface CodeStore {
  gitHost: 'github';
  /** The repository as owner and name, such as `acme/shop`. */
  repository: string;
  defaultBranch: string;
}

/**
 * A Ticket status: one of the triage roles of the framework, then in build, in review and done as
 * seen in the repository.
 */
export type TicketStatus =
  | 'needs-triage'
  | 'needs-info'
  | 'ready-for-agent'
  | 'ready-for-human'
  | 'wontfix'
  | 'in-build'
  | 'in-review'
  | 'done';

/**
 * A person the Project configuration lists, with at least one account, so that an approval found
 * in the Tracker or on the git host can be matched to the list.
 */
export interface Person {
  /** The name to show. */
  name: string;
  /** The account the person uses in the Tracker. */
  trackerAccount?: string;
  /** The account the person uses on the git host. */
  gitHostAccount?: string;
}

/**
 * The Project configuration as far as it could be read. A part is left out when its file has no
 * readable block, or when a key it is read from is missing or wrong; the problems say which.
 */
export interface ProjectConfiguration {
  tracker?: Tracker;
  specStore?: SpecStore;
  code?: CodeStore;
  /** The name the Tracker uses for each Ticket status. */
  ticketStatusNames?: Record<TicketStatus, string>;
  /** The name the Tracker uses for each status of a Question. Left out when the Project configuration does not name them. */
  questionStatusNames?: QuestionStatusNames;
  /** Who may approve Specs. */
  specApprovers?: Person[];
  /** Who may approve Ticket breakdowns. */
  breakdownApprovers?: Person[];
  /** Who may move a Ticket from one Ticket status to another. */
  ticketMovers?: Person[];
  /**
   * The version of the command-line tool that the Project pins, such as `1.4.0`. Only a Project
   * without a Node.js package file records it here; the others pin it in their package file.
   */
  agentFactoryVersion?: string;
  /** How often the dashboard refreshes from the stores, in seconds. Left out when the Project configuration does not say: the dashboard then uses its default. */
  refreshIntervalSeconds?: number;
  /** The drift checks of the Project. Left out when the Project has no drift file: drift is not set up. */
  drift?: DriftConfiguration;
}

/** Something that is wrong in the Project configuration. Its place is the place in its file. */
export interface ConfigurationProblem extends Problem {
  file: ConfigurationFile;
  /**
   * The key the problem is about, from the top of the block down, such as `tracker.site`. The
   * people of a list are counted from 1, as lines are: `spec-approvers[2].name`. Left out when
   * the problem is about the block as a whole.
   */
  key?: string;
}

export interface ParsedProjectConfiguration {
  configuration: ProjectConfiguration;
  /** The problems of all files, file by file, each file's in the order they stand in it. */
  problems: ConfigurationProblem[];
}
