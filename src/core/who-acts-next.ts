import { parseArtifact } from '../conventions/index.js';
import type { Person, ProjectConfiguration, TicketStatus } from '../conventions/index.js';
import type { CodeFacts, PersonFacts } from './facts.js';
import type { Feature, FeatureStatus } from './snapshot.js';

/** The part somebody plays in the next step of a Feature. */
export type ActorRole =
  | 'feature-owner'
  | 'question-assignee'
  | 'spec-approver'
  | 'breakdown-approver'
  | 'ticket-assignee'
  | 'reviewer'
  | 'agent';

/** Who has to act next, by role, and by person where the person is known. */
export interface Actor {
  role: ActorRole;
  /** Left out where no person is known: the role is still given. */
  person?: { name: string; account?: string };
}

/** Who acts next on a Feature, and whether the Feature waits on people, on agents, or on nothing. */
export interface NextActor {
  waitingOn: 'people' | 'agents' | 'nothing';
  actors: Actor[];
}

/** The Tickets of a Feature, as far as who acts next depends on them. */
interface TicketInput {
  id: string;
  status: TicketStatus | 'unknown';
  assignee?: PersonFacts | undefined;
  blockedBy: readonly string[];
}

/** What who acts next on one Feature is worked out from. */
interface NextActorInput {
  status: FeatureStatus;
  owner?: PersonFacts;
  /** The people that the open Questions of the Feature are assigned to. */
  openQuestionAssignees: readonly PersonFacts[];
  tickets: readonly TicketInput[];
  /** The reviewers of the open pull requests, by the Ticket ID the pull request cites. */
  reviewersOf: ReadonlyMap<string, readonly PersonFacts[]>;
  configuration: ProjectConfiguration;
  /** Every Ticket of the project by Ticket ID, to tell whether a blocker is done. */
  statusOfTicket: (id: string) => TicketStatus | 'unknown' | undefined;
}

const people = (actors: Actor[]): NextActor => ({ waitingOn: 'people', actors: unique(actors) });

/** Works out who acts next on a Feature: the table "Who acts next" of the Spec, but for Blocked. */
export function nextActorOf(input: NextActorInput): NextActor {
  const { status, tickets, configuration } = input;
  const owner = (): Actor => personal('feature-owner', input.owner);
  const specApprovers = (): Actor[] => approvers('spec-approver', configuration.specApprovers);
  switch (status) {
    case 'needs-info': {
      const assigned = input.openQuestionAssignees.map((p) => personal('question-assignee', p));
      return people(assigned.length > 0 ? assigned : specApprovers());
    }
    case 'spec-in-progress':
      return people([owner()]);
    case 'spec-awaiting-approval':
      return people(specApprovers());
    case 'breakdown-awaiting-approval':
      return people(
        tickets.length === 0
          ? [owner()]
          : approvers('breakdown-approver', configuration.breakdownApprovers),
      );
    case 'ready':
    case 'in-build': {
      const agentWork = tickets.some(
        (ticket) =>
          ticket.status === 'in-build' ||
          (ticket.status === 'ready-for-agent' &&
            ticket.blockedBy.every((id) => input.statusOfTicket(id) === 'done')),
      );
      if (agentWork) return { waitingOn: 'agents', actors: [{ role: 'agent' }] };
      const movable = tickets.filter((ticket) =>
        ['ready-for-human', 'needs-triage', 'needs-info'].includes(ticket.status),
      );
      const assignees = movable.flatMap((ticket) =>
        ticket.assignee === undefined ? [] : [personal('ticket-assignee', ticket.assignee)],
      );
      return people(assignees.length > 0 ? assignees : [owner()]);
    }
    case 'in-review': {
      const reviewers = tickets
        .filter((ticket) => ticket.status === 'in-review')
        .flatMap((ticket) => input.reviewersOf.get(ticket.id) ?? [])
        .map((person) => personal('reviewer', person));
      return people(reviewers.length > 0 ? reviewers : [{ role: 'reviewer' }]);
    }
    default:
      return { waitingOn: 'nothing', actors: [] };
  }
}

/** Who acts next on a Blocked Feature: whoever acts next on the Features it waits for, counted as they are. */
export function nextActorOfWaited(waited: readonly NextActor[]): NextActor {
  const waitingOn = waited.some((next) => next.waitingOn === 'people')
    ? 'people'
    : waited.some((next) => next.waitingOn === 'agents')
      ? 'agents'
      : 'nothing';
  return { waitingOn, actors: unique(waited.flatMap((next) => next.actors)) };
}

/** The reviewers of the open pull requests, by the Ticket ID each pull request cites. */
export function reviewersByTicket(code: CodeFacts): Map<string, PersonFacts[]> {
  const reviewers = new Map<string, PersonFacts[]>();
  for (const pullRequest of code.openPullRequests) {
    for (const cited of parseArtifact(pullRequest.title, 'pull-request-title').ids) {
      if (cited.kind === 'ticket') {
        reviewers.set(cited.id, [...(reviewers.get(cited.id) ?? []), ...pullRequest.reviewers]);
      }
    }
  }
  return reviewers;
}

/** The open pull request that cites each Ticket, by Ticket ID. The first one that cites it counts. */
export function pullRequestsByTicket(
  code: CodeFacts,
): Map<string, { title: string; link: string }> {
  const found = new Map<string, { title: string; link: string }>();
  for (const { title, link } of code.openPullRequests) {
    for (const cited of parseArtifact(title, 'pull-request-title').ids) {
      if (cited.kind === 'ticket' && !found.has(cited.id)) found.set(cited.id, { title, link });
    }
  }
  return found;
}

/** Whether somebody, given by name or by account, is among the actors. */
function isAmong(actors: readonly Actor[], who: string): boolean {
  return actors.some(
    ({ person }) => person !== undefined && (person.name === who || person.account === who),
  );
}

function personal(role: ActorRole, person: PersonFacts | undefined): Actor {
  return person === undefined
    ? { role }
    : { role, person: { name: person.name, account: person.account } };
}

function approvers(role: ActorRole, listed: readonly Person[] | undefined): Actor[] {
  if (listed === undefined || listed.length === 0) return [{ role }];
  return listed.map((person) => ({
    role,
    person: {
      name: person.name,
      ...(person.trackerAccount !== undefined ? { account: person.trackerAccount } : {}),
    },
  }));
}

function unique(actors: Actor[]): Actor[] {
  const seen = new Set<string>();
  return actors.filter(({ role, person }) => {
    const key = `${role}|${person?.name ?? ''}|${person?.account ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The Features of the snapshot that wait for one person, given by name or by account. A Blocked
 * Feature is not listed for the person it points to: the Feature waited for is.
 */
export function featuresWaitingFor(
  snapshot: { features: readonly Feature[] },
  who: string,
): Feature[] {
  return snapshot.features.filter(
    (feature) => feature.waitsFor.length === 0 && isAmong(feature.actsNext.actors, who),
  );
}
