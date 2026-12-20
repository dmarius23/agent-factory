import { parseArtifact } from '../conventions/index.js';
import type { ArtifactKind, ProjectConfiguration, TicketStatus } from '../conventions/index.js';
import type { CodeFacts, TicketFacts } from './facts.js';
import type { RuleProblem, SnapshotProblem, Ticket } from './snapshot.js';
import type { CitedCommit } from './trace-links.js';

/** The name of each Ticket status as people read it, in the words of the glossary. */
export const TICKET_STATUS_NAMES: Readonly<Record<Ticket['status'], string>> = {
  'needs-triage': 'needs-triage',
  'needs-info': 'needs-info',
  'ready-for-agent': 'ready-for-agent',
  'ready-for-human': 'ready-for-human',
  wontfix: 'wontfix',
  'in-build': 'in build',
  'in-review': 'in review',
  done: 'done',
  unknown: 'Unknown',
};

/**
 * Something that is wrong with the Ticket status of one Ticket. Its artifact is the Ticket ID, its
 * link the link of the Ticket in the Tracker.
 */
export type TicketStatusProblem = RuleProblem<
  'ticket-status-name-unknown' | 'ticket-status-differs-from-git' | 'work-cites-wontfix-ticket'
>;

/** Where one Ticket stands, and what is wrong with it. */
interface TicketStanding {
  status: Ticket['status'];
  problems: TicketStatusProblem[];
}

/** Works out where the Ticket with the given Ticket ID stands: from what the Tracker says about it and from the work in git that cites it. */
type TicketStatusOf = (id: string, facts: TicketFacts) => TicketStanding;

/** The rules that give every Ticket its Ticket status, and what the parser found in the work in git. */
interface TicketStatusRules {
  statusOf: TicketStatusOf;
  /** The problems the parser of `conventions` found in the text of the work, each with the link of the work. */
  problemsOfTheWork: SnapshotProblem[];
  /** Every commit of the code with the Ticket IDs its message cites, in the order the code gives them. */
  commits: CitedCommit[];
}

/** What git shows about a Ticket: the Ticket statuses that are worked out from the code. */
type ShownByGit = 'in-review' | 'in-build' | 'done';

/** In the order of the rules: an open pull request counts before work that is not merged, and that before merged work. */
const SHOWN_BY_GIT: readonly ShownByGit[] = ['in-review', 'in-build', 'done'];

/**
 * The rules that give every Ticket its Ticket status: the first row of the table in the Spec of
 * `core` that applies. The Tracker's own name for a status is translated through the names in the
 * Project configuration. Which Tickets the work in git cites is read by the parser of
 * `conventions`.
 */
export function ticketStatusRules(
  configuration: ProjectConfiguration,
  code: CodeFacts,
): TicketStatusRules {
  const problemsOfTheWork: SnapshotProblem[] = [];
  const shownByGit = new Map<string, Set<ShownByGit>>();
  const commits: CitedCommit[] = [];
  /** Notes what the work shows about the Tickets it cites, and returns their Ticket IDs. */
  const readWork = (
    text: string,
    kind: ArtifactKind,
    link: string,
    shows: ShownByGit,
  ): string[] => {
    const parsed = parseArtifact(text, kind);
    problemsOfTheWork.push(...parsed.problems.map((problem) => ({ ...problem, link })));
    const cites: string[] = [];
    for (const cited of parsed.ids) {
      if (cited.kind !== 'ticket') continue;
      const shown = shownByGit.get(cited.id) ?? new Set();
      shownByGit.set(cited.id, shown.add(shows));
      cites.push(cited.id);
    }
    return cites;
  };
  for (const branch of code.unmergedBranches) {
    readWork(branch.name, 'branch-name', branch.link, 'in-build');
  }
  for (const pullRequest of code.openPullRequests) {
    readWork(pullRequest.title, 'pull-request-title', pullRequest.link, 'in-review');
  }
  for (const commit of code.commits) {
    const shows = commit.onDefaultBranch ? 'done' : 'in-build';
    const cites = readWork(commit.message, 'commit-message', commit.link, shows);
    commits.push({ facts: commit, cites });
  }
  return {
    statusOf: ticketStatusOf(configuration, (id) => shownByGit.get(id) ?? new Set()),
    problemsOfTheWork,
    commits,
  };
}

function ticketStatusOf(
  configuration: ProjectConfiguration,
  shownByGit: (id: string) => ReadonlySet<ShownByGit>,
): TicketStatusOf {
  const names = configuration.ticketStatusNames;
  if (names === undefined) return () => ({ status: 'unknown', problems: [] });
  const statusByName = new Map(
    (Object.entries(names) as [TicketStatus, string][]).map(([status, name]) => [name, status]),
  );

  return (id, facts) => {
    const problem = (code: TicketStatusProblem['code'], message: string): TicketStatusProblem[] => [
      { code, severity: 'warning', artifact: id, message, link: facts.link },
    ];
    const theTrackerSays = `The Tracker says that ${id} is "${facts.status}"`;

    const inTheTracker = statusByName.get(facts.status);
    if (inTheTracker === undefined) {
      return {
        status: 'unknown',
        problems: problem(
          'ticket-status-name-unknown',
          `${theTrackerSays}, and the Project configuration names no Ticket status that way. Move the Ticket to a status that the Project configuration names, or give one of the eight Ticket statuses this name in docs/agents/triage-labels.md.`,
        ),
      };
    }
    const inGit = SHOWN_BY_GIT.find((status) => shownByGit(id).has(status));
    if (inTheTracker === 'wontfix') {
      if (inGit === undefined) return { status: 'wontfix', problems: [] };
      return {
        status: 'wontfix',
        problems: problem(
          'work-cites-wontfix-ticket',
          `${id} is closed as wontfix in the Tracker, but ${WORK_THAT_CITES[inGit]}. Reopen the Ticket in the Tracker, or take the work back.`,
        ),
      };
    }
    if (inGit === undefined) {
      if (isTriageStatus(inTheTracker)) return { status: inTheTracker, problems: [] };
      return {
        status: 'unknown',
        problems: problem(
          'ticket-status-differs-from-git',
          `${theTrackerSays}, but no branch, commit or open pull request cites it, so its Ticket status cannot be worked out. Cite the Ticket ID in the work that was done for it, or move the Ticket to a triage status in the Tracker.`,
        ),
      };
    }
    // A Ticket that is ready to be worked on has been started once git shows work for it: the Tracker is behind.
    const waitsToStart = inTheTracker === 'ready-for-agent' || inTheTracker === 'ready-for-human';
    if ((isTriageStatus(inTheTracker) && !waitsToStart) || inTheTracker === inGit) {
      return { status: inGit, problems: [] };
    }
    return {
      status: inGit,
      problems: problem(
        'ticket-status-differs-from-git',
        `${theTrackerSays}, but git shows it ${TICKET_STATUS_NAMES[inGit]}: ${WORK_THAT_CITES[inGit]}. Move the Ticket to "${names[inGit]}" in the Tracker.`,
      ),
    };
  };
}

/** The work that makes git show a Ticket status, as the rest of a sentence about the Ticket. */
const WORK_THAT_CITES: Readonly<Record<ShownByGit, string>> = {
  'in-review': 'an open pull request cites it',
  'in-build': 'a branch or a commit that is not merged cites it',
  done: 'a commit on the default branch cites it',
};

/** Whether the status is one that only the Tracker knows and that git shows nothing about. */
function isTriageStatus(
  status: TicketStatus,
): status is Exclude<TicketStatus, ShownByGit | 'wontfix'> {
  return status !== 'wontfix' && !(SHOWN_BY_GIT as readonly TicketStatus[]).includes(status);
}
