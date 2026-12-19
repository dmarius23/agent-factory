import { parseArtifact } from '../conventions/index.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { approvalsOf } from './approvals.js';
import type { Sources, TrackerFacts } from './facts.js';
import { approvedBreakdownProblems, featureStatusOf, ticketsDoneOf } from './feature-status.js';
import type { Feature, ProjectSnapshot, Ticket } from './snapshot.js';
import { ticketStatusRules } from './ticket-status.js';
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
    const id = read(facts.record, 'feature-record', facts.link).ids.find(
      (found) => found.kind === 'feature',
    );
    return id === undefined ? [] : [{ name: id.id, facts }];
  });
  const ticketsRead = readTickets(tracker, read);
  const questions = readQuestions(tracker, read);
  const withOpenQuestion = new Set(
    questions.filter(({ open }) => open).map(({ feature }) => feature),
  );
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

  const features = records.map(({ name, facts }): Feature => {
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
    return {
      name,
      title: facts.title,
      status: featureStatusOf({
        dropped: facts.dropped,
        questionOpen: withOpenQuestion.has(name),
        specExists: spec !== undefined,
        specSubmitted: approved?.specSubmitted !== undefined,
        specApproved: featureApprovals.specApproval?.ofCurrentVersion === true,
        breakdownApproved: featureApprovals.breakdownApproval !== undefined,
        ticketStatuses,
      }),
      tickets: ticketsOfFeature,
      ...ticketsDoneOf(ticketStatuses),
      userStories: links.userStoriesOf(name),
      ...featureApprovals,
      link: facts.link,
    };
  });
  problems.push(...problemsOfTheWork, ...links.problems, ...userStoriesWithoutTicket(features));
  return {
    features: features.filter((feature) => feature.status !== 'dropped'),
    droppedFeatures: features.filter((feature) => feature.status === 'dropped'),
    problems,
    requirements: links.requirements,
    legacyEntryPoints: links.legacyEntryPoints,
    commits: links.commits,
    builtAt: input.now.toISOString(),
  };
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
): { id: string; feature: string; open: boolean; link: string }[] {
  return tracker.questions.flatMap(({ text, open, link }) => {
    const id = read(text, 'question', link).ids.find((found) => found.kind === 'question');
    return id === undefined ? [] : [{ id: id.id, feature: id.feature, open, link }];
  });
}
