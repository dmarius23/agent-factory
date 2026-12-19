import { readCoverage } from '../../core/index.js';
import type { Commit, Feature, ProjectSnapshot, Ticket } from '../../core/index.js';

/** What a node of a trace is. */
export type TraceKind =
  | 'requirement'
  | 'legacy-entry-point'
  | 'user-story'
  | 'ticket'
  | 'commit'
  | 'pull-request';

/** One artifact in a row, with the link to its place in its store. */
export interface TraceNode {
  kind: TraceKind;
  /** What a search matches: `REQ-1`, `payments/S1`, `payments.T1`, the full commit ID, `pull/1`. */
  id: string;
  /** What the row shows. */
  label: string;
  link: string;
}

/** The place of a row where a link is missing or broken. */
export type TracePlace = 'origin' | 'user-story' | 'ticket' | 'code';

/** A link that is missing or broken, in the place of the row where it breaks. */
export interface TraceBreak {
  at: TracePlace;
  message: string;
  link: string;
}

/**
 * One row of the traceability view, left to right: where it was asked (a Requirement; later a
 * legacy entry point), the User story, the Ticket, and the code. A place that has no artifact is
 * left out and, when that is wrong, a break says why.
 */
export interface TraceRow {
  /** The Feature the row belongs to. Left out for a row of a commit or Requirement that no Feature owns. */
  feature?: string;
  origin?: TraceNode;
  userStory?: TraceNode;
  ticket?: TraceNode;
  code: TraceNode[];
  breaks: TraceBreak[];
}

const lastPart = (link: string): string => link.split('/').pop() ?? link;

const commitNode = ({ link, message }: Commit): TraceNode => ({
  kind: 'commit',
  id: lastPart(link),
  label: `${lastPart(link).slice(0, 7)} ${message}`,
  link,
});

function codeOf(ticket: Ticket): TraceNode[] {
  const pull = ticket.pullRequest;
  return [
    ...ticket.commits.map(commitNode),
    ...(pull === undefined
      ? []
      : [
          {
            kind: 'pull-request' as const,
            id: `pull/${lastPart(pull.link)}`,
            label: pull.title,
            link: pull.link,
          },
        ]),
  ];
}

const ticketNode = (ticket: Ticket): TraceNode => ({
  kind: 'ticket',
  id: ticket.id,
  label: `${ticket.id} ${ticket.title}`,
  link: ticket.link,
});

const TICKET_PROBLEMS = [
  'ticket-without-traces-to',
  'ticket-traces-to-another-feature',
  'ticket-traces-to-unknown-user-story',
];

/** The rows of one Feature, one for each User story, Requirement and Ticket that meet. */
function rowsOfFeature(snapshot: ProjectSnapshot, feature: Feature): TraceRow[] {
  const problemOf = (code: string, artifact: string) =>
    snapshot.problems.find((p) => p.code === code && 'artifact' in p && p.artifact === artifact);
  const ticketsById = new Map(feature.tickets.map((ticket) => [ticket.id, ticket]));
  const requirementsById = new Map(snapshot.requirements.map((r) => [r.id, r]));
  const rows: TraceRow[] = [];

  for (const story of feature.userStories) {
    const userStory: TraceNode = {
      kind: 'user-story',
      id: story.id,
      label: story.id,
      link: story.link,
    };
    const origins: ({ node: TraceNode } | { brokenBy: TraceBreak } | undefined)[] = [
      ...story.requirements.map((id) => ({
        node: {
          kind: 'requirement' as const,
          id,
          label: id,
          link: requirementsById.get(id)?.link ?? story.link,
        },
      })),
      ...story.legacyEntryPoints.map((id) => ({
        node: { kind: 'legacy-entry-point' as const, id, label: id, link: story.link },
      })),
    ];
    const unknown = problemOf('user-story-traces-to-unknown-requirement', story.id);
    if (unknown !== undefined) {
      origins.push({ brokenBy: { at: 'origin', message: unknown.message, link: unknown.link } });
    }
    if (origins.length === 0) origins.push(undefined);
    const tickets = story.tickets.flatMap((id) => ticketsById.get(id) ?? []);
    for (const origin of origins) {
      for (const ticket of tickets.length === 0 ? [undefined] : tickets) {
        const breaks: TraceBreak[] = [];
        if (origin !== undefined && 'brokenBy' in origin) breaks.push(origin.brokenBy);
        if (ticket === undefined) {
          const missing = problemOf('user-story-without-ticket', story.id);
          breaks.push({
            at: 'ticket',
            message: missing?.message ?? `No Ticket traces to ${story.id}.`,
            link: story.link,
          });
        }
        rows.push({
          feature: feature.name,
          ...(origin !== undefined && 'node' in origin ? { origin: origin.node } : {}),
          userStory,
          ...(ticket === undefined ? {} : { ticket: ticketNode(ticket) }),
          code: ticket === undefined ? [] : codeOf(ticket),
          breaks,
        });
      }
    }
  }

  const coverage = readCoverage(feature);
  for (const gap of coverage?.state === 'counted' ? coverage.gapList : []) {
    const id = `legacy:${gap.name}`;
    const link = feature.spec?.link ?? feature.link;
    rows.push({
      feature: feature.name,
      origin: { kind: 'legacy-entry-point', id, label: id, link },
      code: [],
      breaks: [
        {
          at: 'user-story',
          message: `No User story traces to ${id}. Write a User story with the line "Traces to: ${id}", or mark the entry point as retired in the inventory.`,
          link,
        },
      ],
    });
  }

  for (const ticket of feature.tickets.filter(({ userStories }) => userStories.length === 0)) {
    const problem = TICKET_PROBLEMS.flatMap((code) => problemOf(code, ticket.id) ?? [])[0];
    rows.push({
      feature: feature.name,
      ticket: ticketNode(ticket),
      code: codeOf(ticket),
      breaks: [
        {
          at: 'user-story',
          message: problem?.message ?? `${ticket.id} traces to no User story of ${feature.name}.`,
          link: ticket.link,
        },
      ],
    });
  }
  return rows;
}

/** The rows of one Feature, in the order of its User stories. None for a Feature that does not exist. */
export function traceRowsOf(snapshot: ProjectSnapshot, name: string): TraceRow[] {
  const feature = [...snapshot.features, ...snapshot.droppedFeatures].find((f) => f.name === name);
  return feature === undefined ? [] : rowsOfFeature(snapshot, feature);
}

/** Every row of the project: those of each Feature, then Requirements without a User story, then commits no Ticket owns. */
function allRows(snapshot: ProjectSnapshot): TraceRow[] {
  const features = [...snapshot.features, ...snapshot.droppedFeatures];
  const rows = features.flatMap((feature) => rowsOfFeature(snapshot, feature));
  for (const requirement of snapshot.requirements) {
    if (requirement.userStories.length > 0) continue;
    rows.push({
      origin: {
        kind: 'requirement',
        id: requirement.id,
        label: requirement.id,
        link: requirement.link,
      },
      code: [],
      breaks: [
        {
          at: 'user-story',
          message: `No User story traces to ${requirement.id}. Write a User story with the line "Traces to: ${requirement.id}", or remove the Requirement from the requirements list.`,
          link: requirement.link,
        },
      ],
    });
  }
  for (const commit of snapshot.commits.filter(({ tickets }) => tickets.length === 0)) {
    const cited = snapshot.problems.find(
      (p) => p.code === 'commit-cites-unknown-ticket' && p.link === commit.link,
    );
    rows.push({
      code: [commitNode(commit)],
      breaks: [
        {
          at: 'ticket',
          message: cited?.message ?? `The commit "${commit.message}" cites no Ticket.`,
          link: commit.link,
        },
      ],
    });
  }
  return rows;
}

const matches = (node: TraceNode, wanted: string): boolean => {
  const id = node.id.toLowerCase();
  if (node.kind === 'legacy-entry-point') {
    return id === wanted || id === `legacy:${wanted}`;
  }
  if (node.kind === 'commit') {
    return (
      id === wanted ||
      node.link.toLowerCase() === wanted ||
      (wanted.length >= 4 && id.startsWith(wanted))
    );
  }
  return id === wanted;
};

/**
 * The rows that hold the artifact the text names: a Requirement, a User story, a Ticket or a
 * commit (by its ID, the start of its ID or its link). The whole row is returned, so the chain is
 * shown in both directions from there.
 */
export function searchTrace(snapshot: ProjectSnapshot, text: string): TraceRow[] {
  const wanted = text.trim().toLowerCase();
  if (wanted === '') return [];
  return allRows(snapshot).filter((row) =>
    [row.origin, row.userStory, row.ticket, ...row.code].some(
      (node) => node !== undefined && matches(node, wanted),
    ),
  );
}
