import { parseArtifact } from '../conventions/index.js';
import type { Dependency, ProjectConfiguration } from '../conventions/index.js';
import { approvalsOf } from './approvals.js';
import type { PersonFacts, Sources, TrackerFacts } from './facts.js';
import { dependenciesOf } from './dependencies.js';
import type { FeatureDependencies } from './dependencies.js';
import { approvedBreakdownProblems, featureStatusOf, ticketsDoneOf } from './feature-status.js';
import type {
  Feature,
  Finding,
  ProjectProblem,
  ProjectSnapshot,
  Ticket,
  UnknownFeatureProblem,
} from './snapshot.js';
import {
  errorsFirst,
  factsOfTheSourcesRead,
  sourcesRead,
  withFindings,
  withoutGuessedProblems,
} from './sources-read.js';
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
  /**
   * What other features of the extension found about a Feature, by its short name. `core` puts each
   * on its Feature and knows nothing of its content.
   */
  findings?: ({ feature: string } & Finding)[];
}

/**
 * Builds the project snapshot from the facts of the sources. It only computes: it keeps nothing
 * between calls, changes nothing it is given, and gives the same snapshot for the same facts.
 */
export function buildProjectSnapshot(input: ProjectSnapshotInput): ProjectSnapshot {
  const sourcesOfFacts = sourcesRead(input.sources);
  const { tracker, specStore, approvals, code } = factsOfTheSourcesRead(input.sources);
  const problems: ProjectProblem[] = [];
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
    // Without the code, only a Ticket closed as wontfix can be told: git could move any other.
    const unknownWithoutCode = !sourcesOfFacts.wasRead('code') && standing.status !== 'wontfix';
    problems.push(
      ...(unknownWithoutCode
        ? standing.problems.filter((problem) => problem.code === 'ticket-status-name-unknown')
        : standing.problems),
    );
    return {
      status: unknownWithoutCode ? 'unknown' : standing.status,
      ...links.linksOf(ticket),
    };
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
    const factsOfStatusMissing =
      !sourcesOfFacts.wasRead('spec-store') || !sourcesOfFacts.wasRead('approvals');
    const worked = featureStatusOf({
      dropped: facts.dropped,
      questionOpen: withOpenQuestion.has(name),
      specExists: spec !== undefined,
      specSubmitted: approved?.specSubmitted !== undefined,
      specApproved: featureApprovals.specApproval?.ofCurrentVersion === true,
      breakdownApproved: featureApprovals.breakdownApproval !== undefined,
      ticketStatuses,
    });
    // Whether a Spec was approved, submitted or edited since needs both of those sources.
    const status = factsOfStatusMissing && worked !== 'dropped' ? 'unknown' : worked;
    const { specApproval, ...otherApprovals } = featureApprovals;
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
        questions: questions
          .filter((question) => question.feature === name)
          .map(({ id, open, assignee, link }) => ({
            id,
            open,
            ...(assignee === undefined ? {} : { assignee: assignee.name }),
            link,
          })),
        openQuestions: questions.filter((question) => question.feature === name && question.open)
          .length,
        ...ticketsDoneOf(ticketStatuses),
        userStories: links.userStoriesOf(name),
        // Without the Spec store, nobody can say whether the approved version is the current one.
        ...(sourcesOfFacts.wasRead('spec-store') ? featureApprovals : otherApprovals),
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
  const features = withFindings(
    built.map(({ feature }): Feature => {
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
          waitsFor.length > 0
            ? nextActorOfWaited(waitsFor.map((w) => w.actsNext))
            : feature.actsNext,
      };
    }),
    input.findings ?? [],
  );
  problems.push(
    ...problemsOfTheWork,
    ...problemsOfOrphans(records, ticketsRead, questions),
    ...links.problems,
    ...userStoriesWithoutTicket(features),
    ...waiting.problems,
  );
  const waitedOn = features.filter((feature) => feature.status !== 'dropped');
  return {
    features: features.filter((feature) => feature.status !== 'dropped'),
    droppedFeatures: features.filter((feature) => feature.status === 'dropped'),
    problems: errorsFirst(withoutGuessedProblems(problems, sourcesOfFacts)),
    requirements: links.requirements,
    legacyEntryPoints: links.legacyEntryPoints,
    commits: links.commits,
    waitingOn: waitingCounts(waitedOn),
    unknownFeatures: waitedOn.filter((feature) => feature.status === 'unknown').length,
    sources: sourcesOfFacts.readings,
    builtAt: input.now.toISOString(),
  };
}

function waitingCounts(features: readonly Feature[]): ProjectSnapshot['waitingOn'] {
  const counts = { people: 0, agents: 0, nothing: 0 };
  for (const feature of features) {
    if (feature.status !== 'unknown') counts[feature.actsNext.waitingOn] += 1;
  }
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

/** A problem for each Ticket and Question whose ID names a Feature that the Tracker does not have. */
function problemsOfOrphans(
  records: readonly { name: string }[],
  ticketsRead: readonly ReadTicket[],
  questions: readonly { id: string; feature: string; link: string }[],
): UnknownFeatureProblem[] {
  const known = new Set(records.map(({ name }) => name));
  const orphan = (kind: 'Ticket' | 'Question', id: string, feature: string, link: string) => ({
    code: `${kind === 'Ticket' ? 'ticket' : 'question'}-of-unknown-feature` as const,
    severity: 'error' as const,
    artifact: id,
    message: `${id} names the Feature "${feature}", which is not a Feature of the project, so it shows under no Feature. Correct the short name in the ${kind} ID, or add a Feature record for "${feature}".`,
    link,
  });
  return [
    ...ticketsRead
      .filter(({ feature }) => !known.has(feature))
      .map(({ id, feature, facts }) => orphan('Ticket', id, feature, facts.link)),
    ...questions
      .filter(({ feature }) => !known.has(feature))
      .map(({ id, feature, link }) => orphan('Question', id, feature, link)),
  ];
}
