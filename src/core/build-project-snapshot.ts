import { parseArtifact } from '../conventions/index.js';
import type { Dependency, ProjectConfiguration } from '../conventions/index.js';
import { checkCoverage, inventoryParser } from './coverage.js';
import { driftFindings, DRIFT } from './drift.js';
import { driftSettingsOf } from './drift-settings.js';
import { approvedSpecs, specsWithoutArea, withDriftOwner } from './drift-spec.js';
import type { DriftResult } from './drift.js';
import type { AcceptedCommit } from './accepted-commits.js';
import { acceptedCommitsOf, commitIdOf } from './accepted-commits.js';
import { approvalsOf } from './approvals.js';
import type { PersonFacts, Sources, TrackerFacts } from './facts.js';
import { groupBy } from './group-by.js';
import { dependenciesOf, noDependencies } from './dependencies.js';
import type { DependencyInput, FeatureDependencies } from './dependencies.js';
import {
  approvedBreakdownProblems,
  epicStatusProblems,
  featureStatusOf,
  ticketsDoneOf,
} from './feature-status.js';
import type {
  Feature,
  Finding,
  ProjectProblem,
  ProjectSnapshot,
  SpecSource,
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
import type { SourcesRead } from './sources-read.js';
import { ticketStatusRules } from './ticket-status.js';
import {
  nextActorOf,
  nextActorOfWaited,
  pullRequestsByTicket,
  reviewersByTicket,
} from './who-acts-next.js';
import type { NextActor } from './who-acts-next.js';
import { unownedCodeOf } from './unowned-code.js';
import { traceLinks, userStoriesWithoutTicket } from './trace-links.js';
import type { ReadArtifact, ReadTicket, SnapshotUserStory } from './trace-links.js';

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
  /** Path patterns of files that never belong to a Feature, such as documentation and build files. Without them, none are ignored. */
  ignoredPaths?: string[];
}

/**
 * Builds the project snapshot from the facts of the sources. It only computes: it keeps nothing
 * between calls, changes nothing it is given, and gives the same snapshot for the same facts.
 */
export function buildProjectSnapshot(input: ProjectSnapshotInput): ProjectSnapshot {
  const sourceReadings = sourcesRead(input.sources);
  const facts = factsOfTheSourcesRead(input.sources);
  const problems: ProjectProblem[] = [];
  const parse: ReadArtifact = (text, kind, link) => {
    const parsed = parseArtifact(text, kind);
    problems.push(...parsed.problems.map((problem) => ({ ...problem, link })));
    return parsed;
  };

  // Reading the facts: the artifacts of the Tracker, and the links between them.
  const { statusOf, problemsOfTheWork, commits } = ticketStatusRules(
    input.configuration,
    facts.code,
  );
  const { records, tickets: ticketsRead, questions } = readArtifacts(facts.tracker, parse);
  // A commit that the accepted-commits file clears with a Ticket is traced to it like a commit that cites it.
  const accepted = acceptedCommitsOf(
    facts.code.acceptedCommits,
    facts.code.commits.map((commit) => ({ id: commitIdOf(commit) })),
    new Set(ticketsRead.map(({ id }) => id)),
    (text, link) => parse(text, 'accepted-commits', link),
  );
  const links = traceLinks({
    featuresAndQuestions: [
      ...records.map(({ name, facts: record }) => ({
        kind: 'Feature' as const,
        id: name,
        link: record.link,
      })),
      ...questions.map(({ id, link }) => ({ kind: 'Question' as const, id, link })),
    ],
    tickets: ticketsRead,
    questions: questions.map(({ id, open }) => ({ id, open })),
    specStore: facts.specStore,
    commits: commits.map((commit) => ({
      ...commit,
      cites: [...commit.cites, ...(accepted.byCommit.get(commitIdOf(commit.facts))?.tickets ?? [])],
    })),
    parse,
  });
  const pullRequestOf = pullRequestsByTicket(facts.code);
  const ticketsOf = groupBy(
    ticketsRead.map((ticket) => {
      const ticketStatus = statusOf(ticket.id, ticket.facts);
      // Without the code, only a Ticket closed as wontfix can be told: git could move any other.
      const unknownWithoutCode =
        !sourceReadings.wasRead('code') && ticketStatus.status !== 'wontfix';
      problems.push(
        ...(unknownWithoutCode
          ? ticketStatus.problems.filter((problem) => problem.code === 'ticket-status-name-unknown')
          : ticketStatus.problems),
      );
      const { facts: ticketFacts } = ticket;
      const pullRequest = pullRequestOf.get(ticket.id);
      const entry: Ticket = {
        id: ticket.id,
        title: ticketFacts.title,
        status: unknownWithoutCode ? 'unknown' : ticketStatus.status,
        ...(ticketFacts.assignee === undefined ? {} : { assignee: ticketFacts.assignee.name }),
        ...(pullRequest === undefined ? {} : { pullRequest }),
        canStart: false,
        ...links.linksOf(ticket),
        link: ticketFacts.link,
      };
      return { feature: ticket.feature, entry };
    }),
    ({ feature }) => feature,
  );

  // A Ticket can start now when it is ready and every Ticket that blocks it is done.
  const entries = [...ticketsOf.values()].flat().map(({ entry }) => entry);
  const statusOfEntry = new Map(entries.map((entry) => [entry.id, entry.status]));
  for (const entry of entries) {
    entry.canStart =
      (entry.status === 'ready-for-agent' || entry.status === 'ready-for-human') &&
      entry.blockedBy.every((id) => statusOfEntry.get(id) === 'done');
  }

  // Drift: only Specs that were approved have an Area to drift from.
  const approved = approvedSpecs(facts.specStore.specs, facts.approvals.features);
  // A project without a drift file runs no rule: no finding, no mark.
  const settings = driftSettingsOf(input.configuration);
  const drift: DriftResult = settings.setUp
    ? driftFindings(
        approved,
        facts.code,
        new Set(ticketsRead.map(({ id }) => id)),
        accepted.byCommit,
        { exemptTypes: settings.exemptTypes, repository: input.configuration.code?.repository },
      )
    : { findings: [], exempt: [], accepted: [], problems: [] };
  const driftFindingsOf = [
    ...drift.findings,
    ...(settings.setUp ? specsWithoutArea(approved) : []),
  ];
  const drifted = new Set(driftFindingsOf.map(({ feature }) => feature));

  // Working out the facts of each Feature.
  const context: FeatureContext = {
    input,
    approvals: facts.approvals,
    specStore: facts.specStore,
    sourceReadings,
    ticketsOf: (name) => (ticketsOf.get(name) ?? []).map(({ entry }) => entry),
    questionsOf: groupBy(questions, ({ feature }) => feature),
    assigneeOf: new Map(
      ticketsRead.map(({ id, facts: ticketFacts }) => [id, ticketFacts.assignee]),
    ),
    reviewersOf: reviewersByTicket(facts.code),
    statusById: new Map(
      [...ticketsOf.values()].flat().map(({ entry }) => [entry.id, entry.status]),
    ),
    userStoriesOf: links.userStoriesOf,
    specSourceOf: links.specSourceOf,
    problems,
    drifted,
  };
  const workedOut = records.map((record) => workOutFeature(record, context));
  const dependencyFacts = dependenciesOf(workedOut.map(({ dependencyInput }) => dependencyInput));
  const featuresWorkedOut = withWaitedFor(
    workedOut.map(({ feature }) => feature),
    dependencyFacts.of,
  );
  const inventoryLines = inventoryParser();
  const coverage = checkCoverage(facts.specStore.inventory, featuresWorkedOut, (text, link) => {
    const parsed = inventoryLines.parseArtifact(text, 'inventory');
    problems.push(...parsed.problems.map((problem) => ({ ...problem, link })));
    return parsed;
  });
  const features = withFindings(featuresWorkedOut, [
    ...(input.findings ?? []),
    ...coverage.findings,
    ...driftFindingsOf,
  ]).map((feature) => ({
    ...feature,
    drift: feature.findings?.some(({ by }) => by === DRIFT) ?? false,
    ...acceptedOfFeature(drift.accepted, feature.name),
  }));

  const unowned = unownedCodeOf({
    specs: facts.specStore.specs,
    files: facts.code.files,
    ignoredPaths: input.ignoredPaths ?? [],
    repository: input.configuration.code?.repository,
  });

  // Collecting the problems, and counting.
  problems.push(
    ...problemsOfTheWork,
    ...accepted.problems,
    ...problemsOfOrphans(records, ticketsRead, questions),
    ...links.problems,
    ...userStoriesWithoutTicket(features),
    ...dependencyFacts.problems,
    ...coverage.problems,
    ...unowned.problems,
    ...drift.problems,
  );
  const live = features.filter((feature) => feature.status !== 'dropped');
  return {
    features: live,
    droppedFeatures: features.filter((feature) => feature.status === 'dropped'),
    problems: errorsFirst(withoutGuessedProblems(problems, sourceReadings)),
    requirements: links.requirements,
    legacyEntryPoints: links.legacyEntryPoints,
    ...(coverage.project === undefined ? {} : { coverage: coverage.project }),
    ...(unowned.unownedCode === undefined ? {} : { unownedCode: unowned.unownedCode }),
    commits: links.commits,
    exemptCommits: drift.exempt,
    driftedFeatures: live.filter((feature) => feature.drift).length,
    waitingOn: waitingCounts(live),
    unknownFeatures: live.filter((feature) => feature.status === 'unknown').length,
    sources: sourceReadings.readings,
    builtAt: input.now.toISOString(),
  };
}

/** What the facts of one Feature are worked out from, besides its record. */
interface FeatureContext {
  input: ProjectSnapshotInput;
  approvals: Sources['approvals'];
  specStore: Sources['specStore'];
  sourceReadings: SourcesRead;
  ticketsOf: (feature: string) => Ticket[];
  questionsOf: ReadonlyMap<string, readonly ReadQuestion[]>;
  assigneeOf: ReadonlyMap<string, PersonFacts | undefined>;
  reviewersOf: ReadonlyMap<string, readonly PersonFacts[]>;
  /** Every Ticket of the project by Ticket ID. */
  statusById: ReadonlyMap<string, Ticket['status']>;
  userStoriesOf: (feature: string) => SnapshotUserStory[];
  specSourceOf: (feature: string) => SpecSource | undefined;
  /** Where the problems of the approvals are added. */
  problems: ProjectProblem[];
  /** The short names of the Features with a drift finding. */
  drifted: ReadonlySet<string>;
}

/** The Feature as far as its own facts tell, and what its dependencies are worked out from. */
function workOutFeature(
  { name, facts, dependencies }: ReadFeatureRecord,
  context: FeatureContext,
): { feature: Feature; dependencyInput: DependencyInput } {
  const { input, sourceReadings } = context;
  const tickets = context.ticketsOf(name);
  const ticketStatuses = tickets.map((ticket) => ticket.status);
  const questions = context.questionsOf.get(name) ?? [];
  const openQuestions = questions.filter(({ open }) => open);
  const approved = context.approvals.features.find((entry) => entry.feature === name);
  const spec = context.specStore.specs.find((entry) => entry.feature === name);
  const { approvals, problems } = approvalsOf({
    feature: name,
    spec,
    approvals: approved,
    configuration: input.configuration,
  });
  context.problems.push(
    ...problems,
    ...approvedBreakdownProblems({
      feature: name,
      dropped: facts.dropped,
      breakdownApproval: approvals.breakdownApproval,
      tickets,
    }),
  );
  const specApproved = approvals.specApproval?.ofCurrentVersion === true;
  const breakdownApproved = approvals.breakdownApproval !== undefined;
  const statusFromFacts = featureStatusOf({
    dropped: facts.dropped,
    questionOpen: openQuestions.length > 0,
    specExists: spec !== undefined,
    specSubmitted: approved?.specSubmitted !== undefined,
    specApproved,
    breakdownApproved,
    ticketStatuses,
  });
  // Whether a Spec was approved, submitted or edited since needs both of those sources.
  const approvalFactsMissing =
    !sourceReadings.wasRead('spec-store') || !sourceReadings.wasRead('approvals');
  const status =
    approvalFactsMissing && statusFromFacts !== 'dropped' ? 'unknown' : statusFromFacts;
  const tracker = input.configuration.tracker;
  context.problems.push(
    ...epicStatusProblems({
      feature: name,
      status,
      trackerStatus: facts.status,
      breakdownApproved:
        tracker?.kind === 'jira' ? tracker.epicStatuses?.breakdownApproved : undefined,
      ticketStatusNames: input.configuration.ticketStatusNames,
      link: facts.link,
    }),
  );
  const { specApproval, ...approvalsWithoutSpec } = approvals;
  const ownActsNext = nextActorOf({
    status,
    ...(facts.owner === undefined ? {} : { owner: facts.owner }),
    openQuestionAssignees: openQuestions.flatMap(({ assignee }) =>
      assignee === undefined ? [] : [assignee],
    ),
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      status: ticket.status,
      assignee: context.assigneeOf.get(ticket.id),
      blockedBy: ticket.blockedBy,
    })),
    reviewersOf: context.reviewersOf,
    configuration: input.configuration,
    statusOfTicket: (id) => context.statusById.get(id),
  });
  const actsNext =
    context.drifted.has(name) && status !== 'dropped' && status !== 'unknown'
      ? withDriftOwner(ownActsNext, facts.owner)
      : ownActsNext;
  return {
    feature: {
      name,
      title: facts.title,
      status,
      ...(facts.owner === undefined
        ? {}
        : {
            owner: {
              name: facts.owner.name,
              ...(facts.owner.account === undefined ? {} : { account: facts.owner.account }),
            },
          }),
      actsNext,
      tickets,
      ...(spec === undefined
        ? {}
        : {
            spec: {
              link: spec.link,
              version: spec.version,
              editedAt: spec.editedAt,
              editedBy: spec.editedBy.name,
            },
          }),
      questions: questions.map(({ id, open, answer, assignee, link }) => ({
        id,
        open,
        ...(answer === undefined ? {} : { answer }),
        ...(assignee === undefined ? {} : { assignee: assignee.name }),
        link,
      })),
      openQuestions: openQuestions.length,
      ...ticketsDoneOf(ticketStatuses),
      userStories: context.userStoriesOf(name),
      ...optionalSpecSource(context.specSourceOf(name)),
      // Without the Spec store, nobody can say whether the approved version is the current one.
      ...(sourceReadings.wasRead('spec-store') ? approvals : approvalsWithoutSpec),
      link: facts.link,
      drift: false,
      ...noDependencies(),
      waitsFor: [],
    },
    dependencyInput: {
      name,
      link: facts.link,
      status,
      specApproved,
      breakdownApproved,
      dependencies,
    },
  };
}

/** Puts on each Feature what it waits for and what waits for it. A Blocked Feature acts next as the Features it waits for do. */
function withWaitedFor(
  features: readonly Feature[],
  dependencies: ReadonlyMap<string, FeatureDependencies>,
): Feature[] {
  const ownActsNext = new Map(features.map(({ name, actsNext }) => [name, actsNext]));
  const nobody: NextActor = { waitingOn: 'nothing', actors: [] };
  return features.map((feature) => {
    const own = dependencies.get(feature.name) ?? noDependencies();
    const waitsFor = own.waitsFor.map((unmet) => ({
      ...unmet,
      actsNext: ownActsNext.get(unmet.feature) ?? nobody,
    }));
    return {
      ...feature,
      ...own,
      waitsFor,
      actsNext:
        waitsFor.length > 0 ? nextActorOfWaited(waitsFor.map((w) => w.actsNext)) : feature.actsNext,
    };
  });
}

/** How many of the Features wait on people, on agents and on nothing. A Feature with an Unknown status is left out: nobody can say whom it waits on. */
function waitingCounts(features: readonly Feature[]): ProjectSnapshot['waitingOn'] {
  const counts = { people: 0, agents: 0, nothing: 0 };
  for (const feature of features) {
    if (feature.status !== 'unknown') counts[feature.actsNext.waitingOn] += 1;
  }
  return counts;
}

/** The Features, Tickets and Questions of the Tracker whose text opens with an ID, in the order the Tracker gives them. */
function readArtifacts(tracker: TrackerFacts, parse: ReadArtifact) {
  const records = tracker.features.flatMap((facts): ReadFeatureRecord[] => {
    const parsed = parse(facts.record, 'feature-record', facts.link);
    const id = parsed.ids.find((found) => found.kind === 'feature');
    if (id === undefined) return [];
    return [{ name: id.id, facts, dependencies: dependenciesRead(parsed.lines) }];
  });
  return {
    records,
    tickets: readTickets(tracker, parse),
    questions: readQuestions(tracker, parse),
  };
}

/** A Feature record of the Tracker whose text opens with a Feature line. */
interface ReadFeatureRecord {
  name: string;
  facts: TrackerFacts['features'][number];
  dependencies: Dependency[];
}

/** The Features that the `Depends on:` lines of a Feature record name, each with its stage, in the order written. */
function dependenciesRead(lines: ReturnType<typeof parseArtifact>['lines']): Dependency[] {
  return lines.flatMap((line) => (line.kind === 'depends-on' ? line.targets : []));
}

/** The Tickets of the Tracker whose text opens with a Ticket ID, in the order the Tracker gives them. */
function readTickets(tracker: TrackerFacts, parse: ReadArtifact): ReadTicket[] {
  return tracker.tickets.flatMap((facts) => {
    const parsed = parse(facts.text, 'ticket', facts.link);
    const id = parsed.ids.find((found) => found.kind === 'ticket');
    return id === undefined ? [] : [{ id: id.id, feature: id.feature, lines: parsed.lines, facts }];
  });
}

/** The Questions of the Tracker whose text opens with a Question ID, each with the short name of its Feature. */
function readQuestions(tracker: TrackerFacts, parse: ReadArtifact): ReadQuestion[] {
  return tracker.questions.flatMap(({ text, open, answer, assignee, link }) => {
    const id = parse(text, 'question', link).ids.find((found) => found.kind === 'question');
    return id === undefined
      ? []
      : [{ id: id.id, feature: id.feature, open, answer, assignee, link }];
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

/** A Question of the Tracker whose text opens with a Question ID. */
interface ReadQuestion {
  id: string;
  feature: string;
  open: boolean;
  answer?: string | undefined;
  assignee?: PersonFacts | undefined;
  link: string;
}

function optionalSpecSource(specSource: SpecSource | undefined): { specSource?: SpecSource } {
  return specSource === undefined ? {} : { specSource };
}

/** The commits cleared for the Feature, without the Feature they were cleared for. */
function acceptedOfFeature(
  accepted: DriftResult['accepted'],
  feature: string,
): { acceptedCommits?: AcceptedCommit[] } {
  const ofFeature = accepted.flatMap(({ feature: of, ...commit }) =>
    of === feature ? [commit] : [],
  );
  return ofFeature.length === 0 ? {} : { acceptedCommits: ofFeature };
}
