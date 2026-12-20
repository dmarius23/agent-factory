import type { ArtifactKind, ArtifactLine, ParsedArtifact } from '../conventions/index.js';
import type { CommitFacts, SpecStoreFacts, TicketFacts } from './facts.js';
import { extractionProblems } from './extraction-checks.js';
import type { KnownQuestion } from './extraction-checks.js';
import { sameIdProblems } from './same-id.js';
import type { IdentifiedArtifact, SameIdProblem } from './same-id.js';
import type {
  ExtractionProblem,
  Feature,
  RuleProblem,
  SpecSource,
  SpecSourceProblem,
} from './snapshot.js';

/** One commit in the project snapshot: on the default branch, or not merged into it yet. */
export interface Commit {
  message: string;
  onDefaultBranch: boolean;
  /** The Ticket IDs of the Tickets the commit cites, in the order it cites them. A Ticket that does not exist is left out. */
  tickets: string[];
  link: string;
}

/** One User story of the Spec of a Feature in the project snapshot. */
export interface SnapshotUserStory {
  /** The User story as it is cited from outside its Spec, such as `payments/S3`. */
  id: string;
  /** What the User story says. */
  text: string;
  /** The IDs of the Requirements the User story traces to, such as `REQ-12`. */
  requirements: string[];
  /** The legacy entry points the User story traces to, such as `legacy:GET /invoices`. */
  legacyEntryPoints: string[];
  /** The Ticket IDs of the Tickets that trace to the User story, in the order the Tracker gives them. */
  tickets: string[];
  /** The files or sections its `Evidence:` line names, as written. Left out when it has no such line. */
  evidence?: string[];
  /** The Questions its `Open:` line names: those it waits for. Left out when it has no such line. */
  openQuestions?: string[];
  /** The Questions its `Decided by:` line names. Left out when it has no such line. */
  decidedBy?: string[];
  /** The link of the Spec. */
  link: string;
}

/** One Requirement that the requirements list of the Project declares. */
export interface Requirement {
  /** The ID of the Requirement, such as `REQ-12`. */
  id: string;
  /** The User stories that trace to the Requirement, each as it is cited from outside its Spec. */
  userStories: string[];
  /** The link of the requirements list. */
  link: string;
}

/** One legacy entry point that a User story traces to. No store lists them: each is known by the User stories that name it. */
export interface SnapshotLegacyEntryPoint {
  /** `legacy:` and the name, such as `legacy:GET /invoices`. */
  id: string;
  /** The name of the entry point, such as `GET /invoices`. */
  name: string;
  /** The User stories that trace to the legacy entry point, each as it is cited from outside its Spec. */
  userStories: string[];
}

/** The links of one Ticket: forward to its User stories, back to its commits, and to the Tickets that block it. */
export interface TicketLinks {
  /** The User stories of its Feature that the Ticket traces to, each as it is cited from outside its Spec. */
  userStories: string[];
  /** The commits that cite the Ticket, merged or not, in the order the code gives them. */
  commits: Commit[];
  /** The Ticket IDs of the Tickets that block it, in the order the Tracker gives them. */
  blockedBy: string[];
}

/**
 * A link that is missing or broken. Its artifact is the artifact the link starts from or is missing
 * on, and its link is the link of that artifact.
 */
export type TraceProblem = RuleProblem<
  | 'ticket-without-traces-to'
  | 'ticket-traces-to-another-feature'
  | 'ticket-traces-to-unknown-user-story'
  | 'user-story-without-ticket'
  | 'commit-cites-unknown-ticket'
  | 'user-story-traces-to-unknown-requirement'
>;

/** Reads the text of one artifact through the parser of `conventions` and keeps its problems. */
export type ReadArtifact = (text: string, kind: ArtifactKind, link: string) => ParsedArtifact;

/** A Ticket as it was read from the Tracker. */
export interface ReadTicket {
  /** The Ticket ID, such as `payments.T3`. */
  id: string;
  /** The short name of the Feature that the Ticket ID names. */
  feature: string;
  /** The lines the parser read on the Ticket. */
  lines: readonly ArtifactLine[];
  facts: TicketFacts;
}

/** A commit of the code, with the Ticket IDs that its message cites. */
export interface CitedCommit {
  facts: CommitFacts;
  cites: readonly string[];
}

/** What the links are worked out from. */
interface TraceInput {
  /** The Features and the Questions of the Tracker, which carry an ID of their own as the Tickets do. */
  featuresAndQuestions: readonly IdentifiedArtifact[];
  tickets: readonly ReadTicket[];
  /** The Questions of the Tracker, as far as the checks on the User stories need them. */
  questions: readonly KnownQuestion[];
  specStore: SpecStoreFacts;
  commits: readonly CitedCommit[];
  parse: ReadArtifact;
}

/** Every link of the Project, in both directions. */
interface TraceLinks {
  linksOf: (ticket: ReadTicket) => TicketLinks;
  /** The User stories of the Spec of the Feature with the given short name. None while it has no Spec. */
  userStoriesOf: (feature: string) => SnapshotUserStory[];
  /** What the `Source:` line of the Spec of the Feature says. Nothing while it has no Spec or no readable line. */
  specSourceOf: (feature: string) => SpecSource | undefined;
  requirements: Requirement[];
  legacyEntryPoints: SnapshotLegacyEntryPoint[];
  commits: Commit[];
  /**
   * The links that are missing or broken: first the IDs that more than one artifact carries, then
   * the links of the Tickets, of the User stories and of the commits.
   */
  problems: (TraceProblem | SameIdProblem | SpecSourceProblem | ExtractionProblem)[];
}

/**
 * Works out every link of the Project in both directions. The stores write the forward direction
 * only: a commit cites its Tickets, a Ticket names its User stories, a User story names its
 * Requirements and legacy entry points. A link is held only when both of its ends exist.
 */
export function traceLinks(input: TraceInput): TraceLinks {
  const specStore = readSpecStore(input.specStore, input.questions, input.parse);
  const ofCommits = linkCommits(input.commits, input.tickets);
  const ofTickets = linkTickets(input.tickets, specStore.userStories, ofCommits.byTicket);
  const tickets = input.tickets.map(
    ({ id, facts }): IdentifiedArtifact => ({ kind: 'Ticket', id, link: facts.link }),
  );

  return {
    linksOf: (ticket) => ofTickets.links.get(ticket) ?? NO_LINKS,
    userStoriesOf: (feature) => specStore.userStoriesByFeature.get(feature) ?? [],
    specSourceOf: (feature) => specStore.sourceByFeature.get(feature),
    requirements: specStore.requirements,
    legacyEntryPoints: specStore.legacyEntryPoints,
    commits: ofCommits.commits,
    problems: [
      ...sameIdProblems([...input.featuresAndQuestions, ...tickets, ...specStore.identified]),
      ...ofTickets.problems,
      ...specStore.problems,
      ...ofCommits.problems,
    ],
  };
}

const NO_LINKS: TicketLinks = { userStories: [], commits: [], blockedBy: [] };

/**
 * The commits of the code, each with the Tickets it cites, and the commits of each Ticket by its
 * Ticket ID. A commit on the default branch that cites a Ticket which does not exist is a problem:
 * its artifact is the Ticket ID as the commit cites it, its link the link of the commit.
 */
function linkCommits(cited: readonly CitedCommit[], tickets: readonly ReadTicket[]) {
  const byTicket = new Map<string, Commit[]>(tickets.map(({ id }) => [id, []]));
  const problems: TraceProblem[] = [];
  const commits = cited.map(({ facts, cites }): Commit => {
    const { message, onDefaultBranch, link } = facts;
    const commit: Commit = { message, onDefaultBranch, tickets: [], link };
    for (const id of new Set(cites)) {
      const ofTicket = byTicket.get(id);
      if (ofTicket !== undefined) {
        ofTicket.push(commit);
        commit.tickets.push(id);
      } else if (onDefaultBranch) {
        const [subject] = message.split('\n');
        problems.push({
          code: 'commit-cites-unknown-ticket',
          severity: 'warning',
          artifact: id,
          message: `The commit "${subject}" on the default branch cites ${id}, and the Tracker has no Ticket with that ID. Correct the Ticket ID in the commit message while the commit is fresh, or write the Ticket in the Tracker if it is missing.`,
          link,
        });
      }
    }
    return commit;
  });
  return { commits, byTicket, problems };
}

/**
 * The links of each Ticket. It also notes on each User story the Tickets that trace to it. A
 * Ticket without a `Traces to:` line is a problem, and so is every User story it names that
 * belongs to another Feature or does not exist.
 */
function linkTickets(
  tickets: readonly ReadTicket[],
  userStories: ReadonlyMap<string, SnapshotUserStory>,
  commitsByTicket: ReadonlyMap<string, Commit[]>,
) {
  const idByLink = new Map(tickets.map((ticket) => [ticket.facts.link, ticket.id]));
  const problems: TraceProblem[] = [];
  const links = new Map<ReadTicket, TicketLinks>();
  for (const ticket of tickets) {
    const { id, feature, facts } = ticket;
    const problem = (code: TraceProblem['code'], message: string): void => {
      problems.push({ code, severity: 'error', artifact: id, message, link: facts.link });
    };
    const tracesTo = ticket.lines.filter((line) => line.kind === 'traces-to');
    if (tracesTo.length === 0) {
      problem(
        'ticket-without-traces-to',
        `${id} has no "Traces to:" line. Add one that names the User stories of the Spec of ${feature} that the Ticket is built for, such as "Traces to: ${feature}/S1".`,
      );
    }
    const traced: string[] = [];
    const named = new Map(tracesTo.flatMap((line) => line.targets).map((to) => [to.id, to]));
    for (const target of named.values()) {
      if (target.kind !== 'user-story-reference') continue;
      const userStory = userStories.get(target.id);
      if (target.feature !== feature) {
        problem(
          'ticket-traces-to-another-feature',
          `${id} traces to ${target.id}, a User story of another Feature. Name User stories of the Spec of ${feature} in the "Traces to:" line of the Ticket, or move the Ticket to the Feature ${target.feature}.`,
        );
      } else if (userStory === undefined) {
        problem(
          'ticket-traces-to-unknown-user-story',
          `${id} traces to ${target.id}, and the Spec of ${feature} has no User story S${target.number}. Name a User story of that Spec in the "Traces to:" line of the Ticket, or add the User story to the Spec.`,
        );
      } else {
        traced.push(target.id);
        add(userStory.tickets, id);
      }
    }
    links.set(ticket, {
      userStories: traced,
      commits: commitsByTicket.get(id) ?? [],
      blockedBy: [...new Set(facts.blockedBy.flatMap((link) => idByLink.get(link) ?? []))],
    });
  }
  return { links, problems };
}

/**
 * The User stories that no Ticket traces to, in the Features whose breakdown is approved. Before
 * that approval a User story without a Ticket is no problem, and neither is it while a Spec that
 * was edited waits for approval again: the breakdown approval stays valid, but nobody writes
 * Tickets from a version of the Spec that is not approved. A Feature without any Ticket is left
 * out: an approved breakdown with no Tickets is one problem of the breakdown, and not one of
 * every User story. A Dropped Feature is left out as well, since nothing of it is built any more.
 */
export function userStoriesWithoutTicket(features: readonly Feature[]): TraceProblem[] {
  return features
    .filter(
      (feature) =>
        feature.status !== 'dropped' &&
        feature.specApproval?.ofCurrentVersion === true &&
        feature.breakdownApproval !== undefined &&
        feature.tickets.length > 0,
    )
    .flatMap((feature) =>
      feature.userStories
        .filter((userStory) => userStory.tickets.length === 0)
        .map(
          ({ id, link }): TraceProblem => ({
            code: 'user-story-without-ticket',
            severity: 'warning',
            artifact: id,
            message: `No Ticket traces to ${id}, and the breakdown of ${feature.name} is approved. Write a Ticket for the User story with the line "Traces to: ${id}", or add the User story to that line of the Ticket that builds it.`,
            link,
          }),
        ),
    );
}

/** What the Spec store holds: the Requirements, and the User stories of each Spec with what they trace to. */
function readSpecStore(
  specStore: SpecStoreFacts,
  knownQuestions: readonly KnownQuestion[],
  parse: ReadArtifact,
) {
  const questions = new Map(knownQuestions.map((question) => [question.id, question]));
  const identified: IdentifiedArtifact[] = [];
  const requirements = new Map<string, Requirement>();
  const list = specStore.requirements;
  if (list !== undefined) {
    for (const declared of parse(list.text, 'requirements-list', list.link).ids) {
      if (declared.kind !== 'requirement') continue;
      const { id, place } = declared;
      identified.push({ kind: 'Requirement', id, link: list.link, line: place.line });
      if (!requirements.has(id)) requirements.set(id, { id, userStories: [], link: list.link });
    }
  }

  const problems: (TraceProblem | SpecSourceProblem | ExtractionProblem)[] = [];
  const sourceByFeature = new Map<string, SpecSource>();
  const legacyEntryPoints = new Map<string, SnapshotLegacyEntryPoint>();
  const userStories = new Map<string, SnapshotUserStory>();
  const userStoriesByFeature = new Map<string, SnapshotUserStory[]>();
  for (const spec of specStore.specs) {
    if (userStoriesByFeature.has(spec.feature)) continue;
    const parsed = parse(spec.text, 'spec', spec.link);
    const ofSpec = new Map<number, SnapshotUserStory>();
    for (const found of parsed.ids) {
      if (found.kind !== 'user-story') continue;
      const id = `${spec.feature}/${found.id}`;
      identified.push({ kind: 'User story', id, link: spec.link, line: found.place.line });
      if (found.removed || ofSpec.has(found.number)) continue;
      ofSpec.set(found.number, {
        id,
        text: found.text,
        requirements: [],
        legacyEntryPoints: [],
        tickets: [],
        link: spec.link,
      });
    }
    for (const line of parsed.lines) {
      if (line.kind !== 'traces-to' || line.userStory === undefined) continue;
      const userStory = ofSpec.get(line.userStory);
      if (userStory === undefined) continue;
      for (const target of new Map(line.targets.map((to) => [to.id, to])).values()) {
        if (target.kind === 'requirement') {
          const requirement = requirements.get(target.id);
          // Without a requirements list nobody can say which Requirements exist: no problem is guessed.
          if (requirement === undefined && specStore.requirements === undefined) continue;
          if (requirement === undefined) {
            problems.push({
              code: 'user-story-traces-to-unknown-requirement',
              severity: 'error',
              artifact: userStory.id,
              message: `${userStory.id} traces to ${target.id}, a Requirement that the requirements list does not declare. Declare ${target.id} in the requirements list, or name a Requirement that it declares in the "Traces to:" line of the User story.`,
              link: spec.link,
            });
            continue;
          }
          add(userStory.requirements, target.id);
          add(requirement.userStories, userStory.id);
        } else if (target.kind === 'legacy-entry-point') {
          const entryPoint = legacyEntryPoints.get(target.id) ?? {
            id: target.id,
            name: target.name,
            userStories: [],
          };
          legacyEntryPoints.set(target.id, entryPoint);
          add(userStory.legacyEntryPoints, target.id);
          add(entryPoint.userStories, userStory.id);
        }
      }
    }
    for (const line of parsed.lines) {
      const userStory = 'userStory' in line ? ofSpec.get(line.userStory ?? -1) : undefined;
      if (userStory === undefined) continue;
      if (line.kind === 'evidence') {
        for (const piece of line.pieces) addTo(userStory, 'evidence', piece.value);
      } else if (line.kind === 'open' || line.kind === 'decided-by') {
        const key = line.kind === 'open' ? 'openQuestions' : 'decidedBy';
        for (const target of line.targets) addTo(userStory, key, target.id);
      }
    }
    const source = parsed.lines.find((line) => line.kind === 'source');
    if (source !== undefined) {
      const { origin, repositories, documents } = source;
      sourceByFeature.set(spec.feature, { origin, repositories, documents });
    } else if (!parsed.problems.some(({ code }) => code === 'source-line-unreadable')) {
      problems.push({
        code: 'spec-without-source-line',
        severity: 'warning',
        artifact: spec.feature,
        message: `The Spec of ${spec.feature} has no "Source:" line, so nobody can tell whether it was extracted or written. Add a Source row to the header table of the Spec, or a line "Source: Written", or "Source: Extracted from <repository>@<commit> (<path>, <path>); <document>" for a Spec that was extracted.`,
        link: spec.link,
      });
    }
    problems.push(
      ...extractionProblems({
        feature: spec.feature,
        link: spec.link,
        parsed,
        extracted: source?.origin === 'extracted',
        userStories: new Set(ofSpec.keys()),
        questions,
      }),
    );
    userStoriesByFeature.set(spec.feature, [...ofSpec.values()]);
    for (const userStory of ofSpec.values()) userStories.set(userStory.id, userStory);
  }

  return {
    requirements: [...requirements.values()],
    legacyEntryPoints: [...legacyEntryPoints.values()],
    userStories,
    userStoriesByFeature,
    sourceByFeature,
    identified,
    problems,
  };
}

/** Adds the value to an optional list of the User story, which exists once it holds a value. */
function addTo(
  userStory: SnapshotUserStory,
  key: 'evidence' | 'openQuestions' | 'decidedBy',
  value: string,
): void {
  add((userStory[key] ??= []), value);
}

/** Adds the ID to the list unless the list holds it already. */
function add(ids: string[], id: string): void {
  if (!ids.includes(id)) ids.push(id);
}
