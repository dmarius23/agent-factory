import { blankOutCode } from './code.js';
import { readCommitText } from './commit-text.js';
import { readFeatureRecord } from './feature-record.js';
import { readRequirements } from './requirements-list.js';
import { readQuestion, readTicket } from './ticket-and-question.js';
import type { ArtifactFindings, ArtifactKind, ParsedArtifact, Place } from './types.js';
import { readUserStories, readUserStoryReferences } from './user-stories.js';

/**
 * Reads one thing out of the text of an artifact. `readable` is the text with its code blanked out
 * where the artifact is written in markdown; `text` is the text as it was passed in.
 */
type Reader = (readable: string, text: string) => ArtifactFindings;

interface ArtifactReading {
  /** Whether the artifact is written in markdown, where text inside code is never read. */
  markdown: boolean;
  readers: readonly Reader[];
}

const READING: Record<ArtifactKind, ArtifactReading> = {
  'feature-record': { markdown: true, readers: [readFeatureRecord, readUserStoryReferences] },
  spec: { markdown: true, readers: [readUserStories, readUserStoryReferences] },
  ticket: { markdown: true, readers: [readTicket, readUserStoryReferences] },
  question: { markdown: true, readers: [readQuestion, readUserStoryReferences] },
  'requirements-list': { markdown: true, readers: [readRequirements, readUserStoryReferences] },
  'commit-message': { markdown: false, readers: [readCommitText] },
  'branch-name': { markdown: false, readers: [readCommitText] },
  'pull-request-title': { markdown: false, readers: [readCommitText] },
};

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it,
 * each in the order they stand in the text. Reads no file and calls no network: the caller passes
 * the text in.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  const { markdown, readers } = READING[kind];
  const readable = markdown ? blankOutCode(text) : text;
  const findings = readers.map((read) => read(readable, text));
  return {
    ids: findings.flatMap((found) => found.ids).sort(byPlace),
    lines: [],
    problems: findings.flatMap((found) => found.problems).sort(byPlace),
  };
}

function byPlace(one: { place: Place }, other: { place: Place }): number {
  return one.place.line - other.place.line || one.place.column - other.place.column;
}
