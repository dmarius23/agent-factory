import { AREA, readAreaRows } from './area-line.js';
import { ARTIFACT_KINDS } from './artifact-kinds.js';
import { readCitedTicketIds } from './cited-ticket-ids.js';
import { DEPENDS_ON } from './depends-on.js';
import { DECIDED_BY, EVIDENCE, OPEN } from './extraction-lines.js';
import { FEATURE_KEY, readFeatureRecord } from './feature-record.js';
import { readAcceptedCommits } from './accepted-commits.js';
import { readInventory } from './inventory.js';
import { readLinkingLines } from './linking-lines.js';
import type { LineForm } from './linking-lines.js';
import { blankOutCode } from './markdown-code.js';
import { validatedLineForm } from './registered-lines.js';
import { readRequirements } from './requirements-list.js';
import { SOURCE, readSourceRows } from './source-line.js';
import { byPlace } from './text-positions.js';
import { readQuestion, readTicket } from './ticket-and-question.js';
import { TRACES_TO } from './traces-to.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  ParsedArtifact,
  Parser,
} from './types.js';
import { readUserStories, readUserStoryReferences } from './user-stories.js';

type Reader = (text: ArtifactText) => ArtifactFindings;

/** What reads the IDs of each kind of artifact. Its lines are read apart, for every kind. */
const READERS: Record<ArtifactKind, readonly Reader[]> = {
  'feature-record': [readFeatureRecord, readUserStoryReferences],
  spec: [readUserStories, readUserStoryReferences, readSourceRows, readAreaRows],
  ticket: [readTicket, readUserStoryReferences],
  question: [readQuestion, readUserStoryReferences],
  'requirements-list': [readRequirements, readUserStoryReferences],
  inventory: [readInventory],
  'accepted-commits': [readAcceptedCommits],
  'commit-message': [readCitedTicketIds],
  'branch-name': [readCitedTicketIds],
  'pull-request-title': [readCitedTicketIds],
};

/** The lines of the conventions themselves. */
const OWN_LINE_FORMS: readonly LineForm[] = [
  TRACES_TO,
  DEPENDS_ON,
  SOURCE,
  AREA,
  EVIDENCE,
  OPEN,
  DECIDED_BY,
];

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it,
 * each in the order they stand in the text. Reads no file and calls no network: the caller passes
 * the text in. It knows the lines of the conventions only; for the lines that other Features of
 * the extension register, see `createParser`.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  return parse(text, kind, OWN_LINE_FORMS);
}

/**
 * Creates a parser with which other Features of the extension register further lines. What is
 * registered with one parser is unknown to every other parser and to `parseArtifact`.
 */
export function createParser(): Parser {
  const forms: LineForm[] = [...OWN_LINE_FORMS];
  return {
    registerLine: (definition) => {
      const existingKeys = [FEATURE_KEY, ...forms.map((form) => form.key)];
      forms.push(validatedLineForm(definition, existingKeys));
    },
    parseArtifact: (text, kind) => parse(text, kind, forms),
  };
}

function parse(text: string, kind: ArtifactKind, forms: readonly LineForm[]): ParsedArtifact {
  const readable = ARTIFACT_KINDS[kind].markdown ? blankOutCode(text) : text;
  const artifactText = { written: text, readable };
  const findings = [
    ...READERS[kind].map((read) => read(artifactText)),
    readLinkingLines(artifactText, kind, forms),
  ];
  return {
    ids: findings.flatMap((found) => found.ids ?? []).sort(byPlace),
    lines: findings.flatMap((found) => found.lines ?? []).sort(byPlace),
    problems: findings.flatMap((found) => found.problems ?? []).sort(byPlace),
  };
}
