import { parseArtifact } from '../conventions/index.js';
import type { ArtifactKind, ParsedArtifact, ProjectConfiguration } from '../conventions/index.js';
import { approvalsOf } from './approvals.js';
import type { Sources, TrackerFacts } from './facts.js';
import { approvedBreakdownProblems, featureStatusOf, ticketsDoneOf } from './feature-status.js';
import type { Feature, ProjectSnapshot, Ticket } from './snapshot.js';
import { ticketStatusRules } from './ticket-status.js';
import type { TicketStatusOf } from './ticket-status.js';

/** What the project snapshot is built from. */
export interface ProjectSnapshotInput {
  configuration: ProjectConfiguration;
  sources: Sources;
  /** The current time. `core` reads no clock. */
  now: Date;
}

/** Reads the text of one artifact through the parser of `conventions` and keeps its problems. */
type ReadArtifact = (text: string, kind: ArtifactKind, link: string) => ParsedArtifact;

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

  const { statusOf, problemsOfTheWork } = ticketStatusRules(input.configuration, code);
  const records = tracker.features.flatMap((facts) => {
    const id = read(facts.record, 'feature-record', facts.link).ids.find(
      (found) => found.kind === 'feature',
    );
    return id === undefined ? [] : [{ name: id.id, facts }];
  });
  const tickets = ticketsByFeature(tracker, read, (id, facts) => {
    const standing = statusOf(id, facts);
    problems.push(...standing.problems);
    return standing;
  });
  const withOpenQuestion = featuresWithAnOpenQuestion(tracker, read);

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
      ...featureApprovals,
      link: facts.link,
    };
  });
  problems.push(...problemsOfTheWork);
  return {
    features: features.filter((feature) => feature.status !== 'dropped'),
    droppedFeatures: features.filter((feature) => feature.status === 'dropped'),
    problems,
    builtAt: input.now.toISOString(),
  };
}

/** The Tickets of each Feature, by the short name that the Ticket ID names. */
function ticketsByFeature(
  tracker: TrackerFacts,
  read: ReadArtifact,
  statusOf: TicketStatusOf,
): Map<string, Ticket[]> {
  const tickets = new Map<string, Ticket[]>();
  for (const facts of tracker.tickets) {
    const id = read(facts.text, 'ticket', facts.link).ids.find((found) => found.kind === 'ticket');
    if (id === undefined) continue;
    const ofFeature = tickets.get(id.feature) ?? [];
    const { status } = statusOf(id.id, facts);
    ofFeature.push({ id: id.id, title: facts.title, status, link: facts.link });
    tickets.set(id.feature, ofFeature);
  }
  return tickets;
}

/** The short names of the Features that a Question which is still open belongs to. */
function featuresWithAnOpenQuestion(tracker: TrackerFacts, read: ReadArtifact): Set<string> {
  const features = new Set<string>();
  for (const facts of tracker.questions) {
    const id = read(facts.text, 'question', facts.link).ids.find(
      (found) => found.kind === 'question',
    );
    if (id !== undefined && facts.open) features.add(id.feature);
  }
  return features;
}
