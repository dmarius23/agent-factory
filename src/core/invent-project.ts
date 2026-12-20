import {
  DEFAULT_ACCEPTED_COMMITS_FILE,
  DEFAULT_EXEMPT_COMMIT_TYPES,
  parseArtifact,
} from '../conventions/index.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { CommitFacts, PersonFacts, Sources, SpecApprovalFacts } from './facts.js';
import { inventedInventory, inventedRequirementsList, inventedSpecText } from './invent-spec.js';
import type { InventedEntryPoint, InventedUserStory } from './invent-spec.js';
import { workInventor } from './invent-work.js';
import type { InventedWork } from './invent-work.js';

/** An invented project: a Project configuration and in-memory sources filled with its facts. */
export interface InventedProject {
  configuration: ProjectConfiguration;
  sources: Sources;
}

/**
 * How far the Spec of an invented Feature has come: there is none, it is written and was never
 * submitted, it is submitted and not approved, or it is approved. After that it was edited, which
 * gave it version 2, and then version 2 was approved again.
 *
 * Each step takes a day: written on December 1, 2026 at 09:00 UTC, submitted on December 2,
 * approved on December 3, edited on December 5, approved again on December 6.
 */
export type InventedSpec =
  | 'none'
  | 'written'
  | 'submitted'
  | 'approved'
  | 'approved-then-edited'
  | 'approved-again';

/**
 * How far the breakdown of an invented Feature has come: it is not approved, or it was approved on
 * December 4, 2026 at 09:00 UTC, the day after the Spec was first approved.
 */
export type InventedBreakdown = 'not-approved' | 'approved';

/** A Ticket of an invented Feature. Its Ticket ID is the next free one of the Feature. */
export interface InventedTicket {
  title?: string;
  /**
   * The Tracker's own name for the status of the Ticket. Without it, the name that agrees with the
   * work: `Done`, `In review` or `In build` when work cites the Ticket, else `Ready for agent`.
   */
  status?: string;
  /** The work in git that cites the Ticket. Without it, none does. */
  work?: InventedWork[];
  /**
   * What the `Traces to:` line of the Ticket names, as it is written, such as
   * `payments/S1, payments/S2`. Without it, the first User story of the Feature.
   */
  tracesTo?: string;
  /** The Ticket IDs of the Tickets that block it, of any Feature of the project. Without them, nothing blocks it. */
  blockedBy?: string[];
  /** Who the Ticket is assigned to. Without it, nobody. */
  assignee?: PersonFacts;
  /** The whole text of the Ticket, for a Ticket that is not written by the conventions. */
  text?: string;
}

/** A Question of an invented Feature. Its Question ID is the next free one of the Feature. */
export interface InventedQuestion {
  open: boolean;
  /** The answer of an answered Question. Without it, the Tracker shows none. */
  answer?: string;
  /** Who the Question is assigned to. Without it, Ana Pop; `'nobody'` leaves it unassigned. */
  assignee?: PersonFacts | 'nobody';
  /** The whole text of the Question, for a Question that is not written by the conventions. */
  text?: string;
}

/** What a test or the sample project says about an invented Feature. The rest is made up. */
export interface InventedFeature {
  title?: string;
  /** The owner of the Feature. Without it, Ana Pop; `'nobody'` leaves it without an owner. */
  owner?: PersonFacts | 'nobody';
  /** The whole text of the Feature record, for a record that is not written by the conventions. */
  record?: string;
  /** Whether the Feature was dropped in the Tracker. Without it, it was not. */
  dropped?: boolean;
  /** The Tracker's own name for the status of the Feature record. Without it, the Tracker names none. */
  trackerStatus?: string;
  /**
   * What each `Depends on:` line of the Feature record names, as it is written, such as
   * `payments@spec-approved, customers@shipped`. Without it, the Feature depends on nothing.
   */
  dependsOn?: string[];
  /** Without it, the Feature has no Spec. */
  spec?: InventedSpec;
  /**
   * What the `Source:` line of the Spec says, as it is written after the key, such as
   * `Extracted from legacy-billing@4f2a9c1 (src/Invoices)`. Without it, the Spec was written;
   * `null` leaves the line out.
   */
  source?: string | null;
  /**
   * What the `Area:` line of the Spec says, as it is written after the key, such as
   * `src/payments/**, db/migrations/*payment*`. Without it, a Spec that was ever approved owns
   * `src/<short name>/**` and any other Spec has no such line; `null` leaves the line out.
   */
  area?: string | null;
  /** The User stories of the Spec. Without them, the Spec has one User story, S1. */
  userStories?: InventedUserStory[];
  /** Who approved the Spec, each time it was approved. Without it, Ana Pop did. */
  specApprovedBy?: PersonFacts;
  /** Without it, the breakdown is not approved. */
  breakdown?: InventedBreakdown;
  /** Who approved the breakdown. Without it, Ana Pop did. */
  breakdownApprovedBy?: PersonFacts;
  tickets?: InventedTicket[];
  questions?: InventedQuestion[];
}

/** A commit of the invented git history. */
export interface InventedCommit {
  /** Its ID. Without it, the next free one. */
  id?: string;
  message: string;
  /** The paths the commit touches, relative to the root of the repository. */
  paths: string[];
  /** The name of the author. Without it, Ion Radu. */
  author?: string;
  /** When it was made. Without it, December 10, 2026 at 08:00 UTC. */
  date?: string;
  /** Without it, the commit is on the default branch. */
  onDefaultBranch?: boolean;
  /** Without it, the commit is not a merge commit. */
  merge?: boolean;
  /** The pull request that produced the commit. Without it, none did. */
  pullRequest?: { title: string; branch: string };
}

/** Builds an invented project, Feature by Feature. */
export interface ProjectBuilder {
  /** Adds a Feature with the given short name. */
  feature: (name: string, feature?: InventedFeature) => ProjectBuilder;
  /**
   * Adds a commit that touches the given paths to the invented git history, after those of the
   * Tickets. Commits are added oldest first.
   */
  commit: (commit: InventedCommit) => ProjectBuilder;
  /** Sets the baseline of drift to the commit with the given ID, in full or by its first seven characters. */
  driftSince: (commit: string) => ProjectBuilder;
  /** Sets the exempt commit types of the drift file, in place of the defaults. */
  exemptTypes: (...types: string[]) => ProjectBuilder;
  /** Gives the code the text of the accepted-commits file, as it stands on the default branch. */
  acceptedCommits: (text: string) => ProjectBuilder;
  /** Leaves the drift file out of the Project configuration, so that drift is not set up. */
  driftNotSetUp: () => ProjectBuilder;
  /** Gives the code a list of the files on the default branch, after those of earlier calls. */
  files: (...paths: string[]) => ProjectBuilder;
  /** Gives the project a requirements list that declares the given Requirements, such as `REQ-1`. */
  requirements: (...ids: string[]) => ProjectBuilder;
  /** Gives the project an inventory of legacy entry points with one row for each of the given. */
  inventory: (...entryPoints: InventedEntryPoint[]) => ProjectBuilder;
  /** Leaves the `Confirmed by:` line out of the inventory, so that nobody has confirmed it. */
  unconfirmedInventory: () => ProjectBuilder;
  /** The project as far as it was described. Every call gives new facts, so they can be changed freely. */
  build: () => InventedProject;
}

const SITE = 'https://example.atlassian.net';
const ANA_ACCOUNT = '712020:0a1b2c3d';
/** Ana Pop, who owns every invented Feature and approves its Spec. A new object on every call. */
const ana = (): PersonFacts => ({ name: 'Ana Pop', account: ANA_ACCOUNT });

/**
 * Starts an invented project: a shop that tracks its work in Jira and keeps its Specs in
 * Confluence, both at example.atlassian.net. The tests of `core` and the sample project describe
 * their projects with it.
 */
export function inventProject(): ProjectBuilder {
  const features: { name: string; feature: InventedFeature }[] = [];
  let requirements: string[] | undefined;
  let inventory: InventedEntryPoint[] | undefined;
  let confirmed = true;
  const commits: InventedCommit[] = [];
  let driftSince: string | undefined;
  let driftSetUp = true;
  let exemptTypes: string[] = [...DEFAULT_EXEMPT_COMMIT_TYPES];
  let files: string[] | undefined;
  let acceptedCommits: string | undefined;
  const builder: ProjectBuilder = {
    feature: (name, feature = {}) => {
      features.push({ name, feature });
      return builder;
    },
    commit: (commit) => {
      commits.push(commit);
      return builder;
    },
    driftSince: (commit) => {
      driftSince = commit;
      return builder;
    },
    exemptTypes: (...types) => {
      exemptTypes = types;
      return builder;
    },
    acceptedCommits: (text) => {
      acceptedCommits = text;
      return builder;
    },
    driftNotSetUp: () => {
      driftSetUp = false;
      return builder;
    },
    files: (...paths) => {
      files = [...(files ?? []), ...paths];
      return builder;
    },
    requirements: (...ids) => {
      requirements = ids;
      return builder;
    },
    inventory: (...entryPoints) => {
      inventory = entryPoints;
      return builder;
    },
    unconfirmedInventory: () => {
      confirmed = false;
      return builder;
    },
    build: () => {
      const sources = inventedSources(features);
      // The code gives the newest commit first.
      sources.code.commits.push(...commits.map(inventedCommit).reverse());
      if (driftSince !== undefined) sources.code.driftSince = driftSince;
      if (files !== undefined) sources.code.files = [...files];
      if (acceptedCommits !== undefined) {
        sources.code.acceptedCommits = {
          text: acceptedCommits,
          link: 'https://github.com/acme/shop/blob/main/docs/agents/accepted-commits.md',
        };
      }
      if (inventory !== undefined)
        sources.specStore.inventory = inventedInventory(SITE, inventory, confirmed);
      if (requirements !== undefined) {
        sources.specStore.requirements = inventedRequirementsList(SITE, requirements);
      }
      const configuration = inventedConfiguration();
      if (driftSetUp) {
        configuration.drift = {
          since: driftSince ?? '',
          exemptTypes,
          ignoredPaths: [],
          acceptedCommitsFile: DEFAULT_ACCEPTED_COMMITS_FILE,
        };
      }
      return { configuration, sources };
    },
  };
  return builder;
}

/** Ana Pop unless the invented project says otherwise; nobody for `'nobody'`. */
function optional<K extends string>(
  key: K,
  value: PersonFacts | undefined,
): { [P in K]?: PersonFacts } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: PersonFacts };
}

function personOrAna(who: PersonFacts | 'nobody' | undefined): PersonFacts | undefined {
  if (who === 'nobody') return undefined;
  return who === undefined ? ana() : { ...who };
}

/** What the `Source:` line of a Spec text says, as the Spec store supplies it. */
function originOf(text: string): { origin?: 'extracted' | 'written' } {
  const line = parseArtifact(text, 'spec').lines.find((found) => found.kind === 'source');
  return line?.kind === 'source' ? { origin: line.origin } : {};
}

function inventedConfiguration(): ProjectConfiguration {
  return {
    tracker: {
      kind: 'jira',
      site: 'example.atlassian.net',
      project: 'SHOP',
      epicStatuses: {
        specAwaitingApproval: 'Spec awaiting approval',
        specApproved: 'Breakdown awaiting approval',
        breakdownApproved: 'Ready',
        dropped: 'Dropped',
      },
    },
    specStore: {
      kind: 'confluence',
      site: 'example.atlassian.net',
      space: 'SHOPDOCS',
      parentPage: '1001',
    },
    code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
    ticketStatusNames: {
      'needs-triage': 'Draft',
      'needs-info': 'Needs info',
      'ready-for-agent': 'Ready for agent',
      'ready-for-human': 'Ready for human',
      wontfix: "Won't do",
      'in-build': 'In build',
      'in-review': 'In review',
      done: 'Done',
    },
    specApprovers: [{ name: 'Ana Pop', trackerAccount: ANA_ACCOUNT, gitHostAccount: 'anapop' }],
    breakdownApprovers: [
      { name: 'Ana Pop', trackerAccount: ANA_ACCOUNT, gitHostAccount: 'anapop' },
    ],
    ticketMovers: [{ name: 'Ion Radu', gitHostAccount: 'ionradu' }],
  };
}

/** The facts of an invented commit: its ID is the next free one after those of the Tickets' work. */
function inventedCommit(commit: InventedCommit, index: number): CommitFacts {
  const id = commit.id ?? (0x2f00d00 + index).toString(16);
  return {
    id,
    message: commit.message,
    author: { name: commit.author ?? 'Ion Radu', account: 'ionradu' },
    date: commit.date ?? '2026-12-10T08:00:00Z',
    paths: [...commit.paths],
    ...(commit.merge ? { merge: true } : {}),
    ...(commit.pullRequest === undefined ? {} : { pullRequest: { ...commit.pullRequest } }),
    onDefaultBranch: commit.onDefaultBranch ?? true,
    link: `https://github.com/acme/shop/commit/${id}`,
  };
}

function inventedSources(features: readonly { name: string; feature: InventedFeature }[]): Sources {
  const sources: Sources = {
    tracker: { features: [], tickets: [], questions: [] },
    specStore: { specs: [] },
    code: { unmergedBranches: [], commits: [], openPullRequests: [] },
    approvals: { features: [] },
  };
  let issues = 0;
  const nextIssue = (): string => `${SITE}/browse/SHOP-${++issues}`;
  const inventWork = workInventor(sources.code);
  const linkOfTicket = new Map<string, string>();
  const blockers: { blocked: string[]; by: readonly string[] }[] = [];

  features.forEach(({ name, feature }, index) => {
    const title = feature.title ?? titleFrom(name);
    const link = nextIssue();
    sources.tracker.features.push({
      record: feature.record ?? featureRecord(name, title, feature.dependsOn ?? []),
      title,
      ...optional('owner', personOrAna(feature.owner)),
      dropped: feature.dropped ?? false,
      ...(feature.trackerStatus === undefined ? {} : { status: feature.trackerStatus }),
      link,
    });

    (feature.tickets ?? []).forEach((ticket, ticketIndex) => {
      const ticketTitle = ticket.title ?? `Part ${ticketIndex + 1} of ${title.toLowerCase()}`;
      const ticketLink = nextIssue();
      const blockedBy: string[] = [];
      linkOfTicket.set(`${name}.T${ticketIndex + 1}`, ticketLink);
      blockers.push({ blocked: blockedBy, by: ticket.blockedBy ?? [] });
      sources.tracker.tickets.push({
        text:
          ticket.text ??
          `${name}.T${ticketIndex + 1}\n\nTraces to: ${ticket.tracesTo ?? `${name}/S1`}\n\n${ticketTitle}.`,
        title: ticketTitle,
        status: ticket.status ?? statusAgreeingWith(ticket.work ?? []),
        blockedBy,
        ...(ticket.assignee === undefined ? {} : { assignee: { ...ticket.assignee } }),
        link: ticketLink,
      });
      inventWork(`${name}.T${ticketIndex + 1}`, ticketTitle, ticket.work ?? []);
    });

    (feature.questions ?? []).forEach((question, questionIndex) => {
      sources.tracker.questions.push({
        text:
          question.text ??
          `${name}.Q${questionIndex + 1}\n\nWhat is still open about ${title.toLowerCase()}?`,
        open: question.open,
        ...(question.answer === undefined ? {} : { answer: question.answer }),
        ...optional('assignee', personOrAna(question.assignee)),
        link: nextIssue(),
      });
    });

    const spec = feature.spec ?? 'none';
    if (spec === 'none') return;
    const edited = spec === 'approved-then-edited' || spec === 'approved-again';
    const everApproved = spec !== 'written' && spec !== 'submitted';
    const area = feature.area === undefined && everApproved ? `src/${name}/**` : feature.area;
    const specText = inventedSpecText(
      title,
      feature.userStories,
      feature.source,
      area === null ? undefined : area,
    );
    sources.specStore.specs.push({
      feature: name,
      text: specText,
      ...originOf(specText),
      version: edited ? '2' : '1',
      editedAt: edited ? '2026-12-05T09:00:00Z' : '2026-12-01T09:00:00Z',
      editedBy: ana(),
      link: `${SITE}/wiki/spaces/SHOPDOCS/pages/${2001 + index}`,
    });
    if (spec === 'written') return;
    sources.approvals.features.push({
      feature: name,
      specSubmitted: { at: '2026-12-02T09:00:00Z', link },
      specApprovals: inventedSpecApprovals(spec, feature.specApprovedBy ?? ana(), link),
      breakdownApprovals:
        feature.breakdown === 'approved'
          ? [
              {
                by: { ...(feature.breakdownApprovedBy ?? ana()) },
                at: '2026-12-04T09:00:00Z',
                link,
              },
            ]
          : [],
    });
  });
  for (const { blocked, by } of blockers) {
    blocked.push(...by.flatMap((id) => linkOfTicket.get(id) ?? []));
  }
  return sources;
}

/** The approvals of a Spec that was submitted: of version 1, and of version 2 once it was approved again. */
function inventedSpecApprovals(
  spec: InventedSpec,
  approver: PersonFacts,
  link: string,
): SpecApprovalFacts[] {
  const approvals: SpecApprovalFacts[] = [];
  if (spec !== 'submitted') {
    approvals.push({ by: { ...approver }, at: '2026-12-03T09:00:00Z', version: '1', link });
  }
  if (spec === 'approved-again') {
    approvals.push({ by: { ...approver }, at: '2026-12-06T09:00:00Z', version: '2', link });
  }
  return approvals;
}

/** The text of a Feature record: its `Feature:` line, its `Depends on:` lines and its title. */
function featureRecord(name: string, title: string, dependsOn: readonly string[]): string {
  const lines = [`Feature: ${name}`, ...dependsOn.map((written) => `Depends on: ${written}`)];
  return `${lines.join('\n')}\n\n${title}.`;
}

/** A title for a short name: `extract-spec` gives `Extract spec`. */
function titleFrom(name: string): string {
  const words = name.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The Tracker's name for the Ticket status that git shows for the work, or Ready for agent when there is none. */
function statusAgreeingWith(work: readonly InventedWork[]): string {
  if (work.includes('open-pull-request')) return 'In review';
  if (work.some((piece) => piece !== 'commit-on-default-branch')) return 'In build';
  return work.length > 0 ? 'Done' : 'Ready for agent';
}
