import { parseArtifact } from '../conventions/index.js';
import type { Dependency, ProjectConfiguration } from '../conventions/index.js';
import { approvalsOf } from './approvals.js';
import type { PersonFacts, Sources, TrackerFacts } from './facts.js';
import { dependenciesOf } from './dependencies.js';
import type { FeatureDependencies } from './dependencies.js';
import { approvedBreakdownProblems, featureStatusOf, ticketsDoneOf } from './feature-status.js';
import type { Feature, ProjectSnapshot, Ticket } from './snapshot.js';
import { ticketStatusRules } from './ticket-status.js';
import { nextActorOf, nextActorOfWaited, reviewersByTicket } from './who-acts-next.js';
import type { NextActor } from './who-acts-next.js';
import { traceLinks, userStoriesWithoutTicket } from './trace-links.js';
import type { ReadArtifact, ReadTicket, TicketLinks } from './trace-links.js';

/** What the project snapshot is built from. */
export interface ProjectSnapshotInput {
  configuration: ProjectConfiguration;
  sources: Sources;
  /** The current time. `core` reads no clock. */
  now: Date;
}

/**
 * Builds the project snapshot from the facts of the sources. It only computes: it keeps nothing
 * between calls, changes nothing it is given, and gives the same snapshot for the same facts.
 */
export function buildProjectSnapshot(input: ProjectSnapshotInput): ProjectSnapshot {
  const { tracker, specStore, approvals, code } = input.sources;
  const problems: ProjectSnapshot['problems'] = [];
  const read: ReadArtifact = (text, kind, link) => {
    const parsed = parseArtifact(text, kind);
    problems.push(...parsed.problems.map((problem) => ({ ...problem, link })));
    return parsed;
  };

  const { statusOf, problemsOfTheWork, commits } = ticketStatusRules(input.configuration, code);
  const records = tracker.features.flatMap((facts) => {
    const parsed = read(facts.record, 'feature-record', facts.link);
    const id = parsed.ids.find((found) => found.kind === 'feature');
    if (id === undefined) return [];
    return [{ name: id.id, facts, dependencies: dependenciesRead(parsed.lines) }];
  });
  const ticketsRead = readTickets(tracker, read);
  const questions = readQuestions(tracker, read);
  const withOpenQuestion = new Set(
    questions.filter(({ open }) => open).map(({ feature }) => feature),
  );
  const assigneeOf = new Map(ticketsRead.map(({ id, facts }) => [id, facts.assignee]));
  const reviewersOf = reviewersByTicket(code);
  const links = traceLinks({
    featuresAndQuestions: [
      ...records.map(({ name, facts }) => ({
        kind: 'Feature' as const,
        id: name,
        link: facts.link,
      })),
      ...questions.map(({ id, link }) => ({ kind: 'Question' as const, id, link })),
    ],
    tickets: ticketsRead,
    specStore,
    commits,
    read,
  });
  const tickets = ticketsByFeature(ticketsRead, (ticket) => {
    const standing = statusOf(ticket.id, ticket.facts);
    problems.push(...standing.problems);
    return { status: standing.status, ...links.linksOf(ticket) };
  });

  const statusById = new Map(
    [...tickets.values()].flat().map((ticket) => [ticket.id, ticket.status]),
  );
  const built = records.map(({ name, facts, dependencies }) => {
    const ticketsOfFeature = tickets.get(name) ?? [];
    const ticketStatuses = ticketsOfFeature.map((ticket) => ticket.status);
    const approved = approvals.features.find((entry) => entry.feature === name);
    const spec = specStore.specs.find((entry) => entry.feature === name);
    const { approvals: featureApprovals, problems: approvalProblems } = approvalsOf({
      feature: name,
      spec,
      approvals: approved,
      configuration: input.configuration,
    });
    problems.push(...approvalProblems);
    problems.push(
      ...approvedBreakdownProblems({
        feature: name,
        dropped: facts.dropped,
        breakdownApproval: featureApprovals.breakdownApproval,
        tickets: ticketsOfFeature,
      }),
    );
    const status = featureStatusOf({
      dropped: facts.dropped,
      questionOpen: withOpenQuestion.has(name),
      specExists: spec !== undefined,
      specSubmitted: approved?.specSubmitted !== undefined,
      specApproved: featureApprovals.specApproval?.ofCurrentVersion === true,
      breakdownApproved: featureApprovals.breakdownApproval !== undefined,
      ticketStatuses,
    });
    const actsNext = nextActorOf({
      status,
      ...(facts.owner === undefined ? {} : { owner: facts.owner }),
      openQuestionAssignees: questions.flatMap((question) =>
        question.feature === name && question.open && question.assignee !== undefined
          ? [question.assignee]
          : [],
      ),
      tickets: ticketsOfFeature.map((ticket) => ({
        id: ticket.id,
        status: ticket.status,
        assignee: assigneeOf.get(ticket.id),
        blockedBy: ticket.blockedBy,
      })),
      reviewersOf,
      configuration: input.configuration,
      statusOfTicket: (id) => statusById.get(id),
    });
    return {
      feature: {
        name,
        title: facts.title,
        status,
        actsNext,
        tickets: ticketsOfFeature,
        ...ticketsDoneOf(ticketStatuses),
        userStories: links.userStoriesOf(name),
        ...featureApprovals,
        link: facts.link,
      },
      dependencyInput: {
        name,
        link: facts.link,
        status,
        specApproved: featureApprovals.specApproval?.ofCurrentVersion === true,
        breakdownApproved: featureApprovals.breakdownApproval !== undefined,
        dependencies,
      },
    };
  });
  const waiting = dependenciesOf(built.map(({ dependencyInput }) => dependencyInput));
  const ownActsNext = new Map(built.map(({ feature }) => [feature.name, feature.actsNext]));
  const nobody: NextActor = { waitingOn: 'nothing', actors: [] };
  const features = built.map(({ feature }): Feature => {
    const mine = waiting.of.get(feature.name) as FeatureDependencies;
    const waitsFor = mine.waitsFor.map((unmet) => ({
      ...unmet,
      actsNext: ownActsNext.get(unmet.feature) ?? nobody,
    }));
    return {
      ...feature,
      ...mine,
      waitsFor,
      actsNext:
        waitsFor.length > 0 ? nextActorOfWaited(waitsFor.map((w) => w.actsNext)) : feature.actsNext,
    };
  });
  problems.push(
    ...problemsOfTheWork,
    ...links.problems,
    ...userStoriesWithoutTicket(features),
    ...waiting.problems,
  );
  return {
    features: features.filter((feature) => feature.status !== 'dropped'),
    droppedFeatures: features.filter((feature) => feature.status === 'dropped'),
    problems,
    requirements: links.requirements,
    legacyEntryPoints: links.legacyEntryPoints,
    commits: links.commits,
    waitingOn: waitingCounts(features.filter((feature) => feature.status !== 'dropped')),
    builtAt: input.now.toISOString(),
  };
}

function waitingCounts(features: readonly Feature[]): ProjectSnapshot['waitingOn'] {
  const counts = { people: 0, agents: 0, nothing: 0 };
  for (const feature of features) counts[feature.actsNext.waitingOn] += 1;
  return counts;
}

/** The Features that the `Depends on:` lines of a Feature record name, each with its stage, in the order written. */
function dependenciesRead(lines: ReturnType<typeof parseArtifact>['lines']): Dependency[] {
  return lines.flatMap((line) => (line.kind === 'depends-on' ? line.targets : []));
}

/** The Tickets of the Tracker whose text opens with a Ticket ID, in the order the Tracker gives them. */
function readTickets(tracker: TrackerFacts, read: ReadArtifact): ReadTicket[] {
  return tracker.tickets.flatMap((facts) => {
    const parsed = read(facts.text, 'ticket', facts.link);
    const id = parsed.ids.find((found) => found.kind === 'ticket');
    return id === undefined ? [] : [{ id: id.id, feature: id.feature, lines: parsed.lines, facts }];
  });
}

/** The Tickets of each Feature, by the short name that the Ticket ID names. */
function ticketsByFeature(
  ticketsRead: readonly ReadTicket[],
  standingOf: (ticket: ReadTicket) => Pick<Ticket, 'status' | keyof TicketLinks>,
): Map<string, Ticket[]> {
  const tickets = new Map<string, Ticket[]>();
  for (const ticket of ticketsRead) {
    const ofFeature = tickets.get(ticket.feature) ?? [];
    const { facts } = ticket;
    ofFeature.push({ id: ticket.id, title: facts.title, ...standingOf(ticket), link: facts.link });
    tickets.set(ticket.feature, ofFeature);
  }
  return tickets;
}

/** The Questions of the Tracker whose text opens with a Question ID, each with the short name of its Feature. */
function readQuestions(
  tracker: TrackerFacts,
  read: ReadArtifact,
): {
  id: string;
  feature: string;
  open: boolean;
  assignee?: PersonFacts | undefined;
  link: string;
}[] {
  return tracker.questions.flatMap(({ text, open, assignee, link }) => {
    const id = read(text, 'question', link).ids.find((found) => found.kind === 'question');
    return id === undefined ? [] : [{ id: id.id, feature: id.feature, open, assignee, link }];
  });
}
