import { readCitedTicketIds } from './cited-ticket-ids.js';
import { DEPENDS_ON } from './depends-on.js';
import { FEATURE_KEY, readFeatureRecord } from './feature-record.js';
import { readLinkingLines } from './linking-lines.js';
import type { LineForm } from './linking-lines.js';
import { blankOutCode } from './markdown-code.js';
import { lineFormOf } from './registered-lines.js';
import { readRequirements } from './requirements-list.js';
import { readQuestion, readTicket } from './ticket-and-question.js';
import { TRACES_TO } from './traces-to.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  ParsedArtifact,
  Parser,
  Place,
} from './types.js';
import { readUserStories, readUserStoryReferences } from './user-stories.js';

type Reader = (text: ArtifactText) => ArtifactFindings;

interface ArtifactReading {
  /** Whether the artifact is written in markdown, where text inside code is never read. */
  markdown: boolean;
  /** What reads the IDs of the artifact. Its linking lines are read apart, for every kind. */
  readers: readonly Reader[];
}

const READING: Record<ArtifactKind, ArtifactReading> = {
  'feature-record': { markdown: true, readers: [readFeatureRecord, readUserStoryReferences] },
  spec: { markdown: true, readers: [readUserStories, readUserStoryReferences] },
  ticket: { markdown: true, readers: [readTicket, readUserStoryReferences] },
  question: { markdown: true, readers: [readQuestion, readUserStoryReferences] },
  'requirements-list': { markdown: true, readers: [readRequirements, readUserStoryReferences] },
  'commit-message': { markdown: false, readers: [readCitedTicketIds] },
  'branch-name': { markdown: false, readers: [readCitedTicketIds] },
  'pull-request-title': { markdown: false, readers: [readCitedTicketIds] },
};

/** The linking lines of the conventions themselves. */
const OWN_LINES: readonly LineForm[] = [TRACES_TO, DEPENDS_ON];

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it,
 * each in the order they stand in the text. Reads no file and calls no network: the caller passes
 * the text in. It knows the lines of the conventions only; for lines that other features register,
 * see `createParser`.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  return parse(text, kind, OWN_LINES);
}

/**
 * Creates a parser with which other features register further lines. What is registered with one
 * parser is unknown to every other parser and to `parseArtifact`.
 */
export function createParser(): Parser {
  const lines: LineForm[] = [...OWN_LINES];
  return {
    registerLine: (definition) => {
      const existingKeys = [FEATURE_KEY, ...lines.map((line) => line.key)];
      lines.push(lineFormOf(definition, existingKeys));
    },
    parseArtifact: (text, kind) => parse(text, kind, lines),
  };
}

function parse(text: string, kind: ArtifactKind, lines: readonly LineForm[]): ParsedArtifact {
  const { markdown, readers } = READING[kind];
  const artifactText = { written: text, readable: markdown ? blankOutCode(text) : text };
  const findings = [
    ...readers.map((read) => read(artifactText)),
    readLinkingLines(artifactText, kind, lines),
  ];
  return {
    ids: findings.flatMap((found) => found.ids ?? []).sort(byPlace),
    lines: findings.flatMap((found) => found.lines ?? []).sort(byPlace),
    problems: findings.flatMap((found) => found.problems ?? []).sort(byPlace),
  };
}

function byPlace(one: { place: Place }, other: { place: Place }): number {
  return one.place.line - other.place.line || one.place.column - other.place.column;
}
