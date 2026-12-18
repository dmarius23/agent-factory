import { readCitedTicketIds } from './cited-ticket-ids.js';
import { readDependsOn } from './depends-on.js';
import { readFeatureRecord } from './feature-record.js';
import { blankOutCode } from './markdown-code.js';
import { readRequirements } from './requirements-list.js';
import { readQuestion, readTicket } from './ticket-and-question.js';
import { readTracesToOfSpec, readTracesToOfTicket } from './traces-to.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  ParsedArtifact,
  Place,
} from './types.js';
import { readUserStories, readUserStoryReferences } from './user-stories.js';

type Reader = (text: ArtifactText) => ArtifactFindings;

interface ArtifactReading {
  /** Whether the artifact is written in markdown, where text inside code is never read. */
  markdown: boolean;
  readers: readonly Reader[];
}

const READING: Record<ArtifactKind, ArtifactReading> = {
  'feature-record': {
    markdown: true,
    readers: [readFeatureRecord, readUserStoryReferences, readDependsOn],
  },
  spec: {
    markdown: true,
    readers: [readUserStories, readUserStoryReferences, readTracesToOfSpec],
  },
  ticket: {
    markdown: true,
    readers: [readTicket, readUserStoryReferences, readTracesToOfTicket],
  },
  question: { markdown: true, readers: [readQuestion, readUserStoryReferences] },
  'requirements-list': { markdown: true, readers: [readRequirements, readUserStoryReferences] },
  'commit-message': { markdown: false, readers: [readCitedTicketIds] },
  'branch-name': { markdown: false, readers: [readCitedTicketIds] },
  'pull-request-title': { markdown: false, readers: [readCitedTicketIds] },
};

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it,
 * each in the order they stand in the text. Reads no file and calls no network: the caller passes
 * the text in.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  const { markdown, readers } = READING[kind];
  const artifactText = { written: text, readable: markdown ? blankOutCode(text) : text };
  const findings = readers.map((read) => read(artifactText));
  return {
    ids: findings.flatMap((found) => found.ids ?? []).sort(byPlace),
    lines: findings.flatMap((found) => found.lines ?? []).sort(byPlace),
    problems: findings.flatMap((found) => found.problems ?? []).sort(byPlace),
  };
}

function byPlace(one: { place: Place }, other: { place: Place }): number {
  return one.place.line - other.place.line || one.place.column - other.place.column;
}
