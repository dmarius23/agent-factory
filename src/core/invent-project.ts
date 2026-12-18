import type { ProjectConfiguration } from '../conventions/index.js';
import type { PersonFacts, Sources } from './facts.js';
import { workInventor } from './invent-work.js';
import type { InventedWork } from './invent-work.js';

/** An invented project: a Project configuration and in-memory sources filled with its facts. */
export interface InventedProject {
  configuration: ProjectConfiguration;
  sources: Sources;
}

/**
 * How far the Spec of an invented Feature has come: there is none, it is written and was never
 * submitted, it is submitted and not approved, or it is approved.
 */
export type InventedSpec = 'none' | 'written' | 'submitted' | 'approved';

/** A Ticket of an invented Feature. Its Ticket ID is the next free one of the Feature. */
export interface InventedTicket {
  title?: string;
  /** The Tracker's own name for the status of the Ticket. Without it, `Ready for agent`. */
  status?: string;
  /** The work in git that cites the Ticket. Without it, none does. */
  work?: InventedWork[];
  /** The whole text of the Ticket, for a Ticket that is not written by the conventions. */
  text?: string;
}

/** A Question of an invented Feature. Its Question ID is the next free one of the Feature. */
export interface InventedQuestion {
  open: boolean;
  /** The whole text of the Question, for a Question that is not written by the conventions. */
  text?: string;
}

/** What a test or the sample project says about an invented Feature. The rest is made up. */
export interface InventedFeature {
  title?: string;
  /** The whole text of the Feature record, for a record that is not written by the conventions. */
  record?: string;
  /** Without it, the Feature has no Spec. */
  spec?: InventedSpec;
  tickets?: InventedTicket[];
  questions?: InventedQuestion[];
}

/** Builds an invented project, Feature by Feature. */
export interface ProjectBuilder {
  /** Adds a Feature with the given short name. */
  feature: (name: string, feature?: InventedFeature) => ProjectBuilder;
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
  const builder: ProjectBuilder = {
    feature: (name, feature = {}) => {
      features.push({ name, feature });
      return builder;
    },
    build: () => ({ configuration: inventedConfiguration(), sources: inventedSources(features) }),
  };
  return builder;
}

function inventedConfiguration(): ProjectConfiguration {
  return {
    tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP' },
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

  features.forEach(({ name, feature }, index) => {
    const title = feature.title ?? titleFrom(name);
    const link = nextIssue();
    sources.tracker.features.push({
      record: feature.record ?? `Feature: ${name}\n\n${title}.`,
      title,
      owner: ana(),
      dropped: false,
      link,
    });

    (feature.tickets ?? []).forEach((ticket, ticketIndex) => {
      const ticketTitle = ticket.title ?? `Part ${ticketIndex + 1} of ${title.toLowerCase()}`;
      sources.tracker.tickets.push({
        text:
          ticket.text ?? `${name}.T${ticketIndex + 1}\n\nTraces to: ${name}/S1\n\n${ticketTitle}.`,
        title: ticketTitle,
        status: ticket.status ?? 'Ready for agent',
        blockedBy: [],
        link: nextIssue(),
      });
      inventWork(`${name}.T${ticketIndex + 1}`, ticketTitle, ticket.work ?? []);
    });

    (feature.questions ?? []).forEach((question, questionIndex) => {
      sources.tracker.questions.push({
        text:
          question.text ??
          `${name}.Q${questionIndex + 1}\n\nWhat is still open about ${title.toLowerCase()}?`,
        open: question.open,
        assignee: ana(),
        link: nextIssue(),
      });
    });

    const spec = feature.spec ?? 'none';
    if (spec === 'none') return;
    sources.specStore.specs.push({
      feature: name,
      text: `# ${title}\n\n## User stories\n\n- S1: As a customer, I want ${title.toLowerCase()}, so that the shop works for me.\n`,
      version: '1',
      editedAt: '2026-12-01T09:00:00Z',
      editedBy: ana(),
      link: `${SITE}/wiki/spaces/SHOPDOCS/pages/${2001 + index}`,
    });
    if (spec === 'written') return;
    sources.approvals.features.push({
      feature: name,
      specSubmitted: { at: '2026-12-02T09:00:00Z', link },
      specApprovals:
        spec === 'approved' ? [{ by: ana(), at: '2026-12-03T09:00:00Z', version: '1', link }] : [],
      breakdownApprovals: [],
    });
  });
  return sources;
}

/** A title for a short name: `extract-spec` gives `Extract spec`. */
function titleFrom(name: string): string {
  const words = name.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
