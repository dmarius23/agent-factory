/** The kinds of artifact whose text the parser reads. */
export type ArtifactKind = 'commit-message' | 'branch-name' | 'pull-request-title';

/**
 * Where something stands in the text. Lines and columns count from 1. Columns and lengths count
 * UTF-16 code units, as JavaScript strings do.
 */
export interface Place {
  line: number;
  column: number;
  length: number;
}

/** A Ticket ID cited in the text, such as `payments.T3`. */
export interface TicketId {
  kind: 'ticket';
  /** The ID in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature the Ticket belongs to. */
  feature: string;
  number: number;
  place: Place;
}

/** An ID found in the text of an artifact. */
export type ArtifactId = TicketId;

/** A line that links artifacts. No kind of artifact read so far carries one. */
export type ArtifactLine = never;

/** Something that is wrong in the text, in a form the command-line tool and the dashboard show unchanged. */
export interface Problem {
  /** Stable across versions, so that callers can filter and count by it. */
  code: ProblemCode;
  severity: 'error' | 'warning';
  /** Says what is wrong and how to fix it. */
  message: string;
  place: Place;
}

export type ProblemCode =
  | 'ticket-id-lower-case-t'
  | 'ticket-id-capital-in-feature'
  | 'ticket-id-number-zero'
  | 'ticket-id-feature-too-long';

export interface ParsedArtifact {
  ids: ArtifactId[];
  lines: ArtifactLine[];
  problems: Problem[];
}

const MAX_SHORT_NAME_LENGTH = 40;

/**
 * Anything shaped like a Ticket ID, valid or nearly valid: a short name, a dot, the letter T and a
 * number. It has to stand on its own: not as the end of a longer word or of a dotted name, and not
 * followed by more letters or digits. Each match is then judged in `readTicketIds`.
 *
 * The number is capped at 15 digits so that it is always exact as a JavaScript number.
 */
const TICKET_ID_CANDIDATE =
  /(?<![\p{L}\p{N}.-])([A-Za-z][A-Za-z0-9-]*)\.([Tt])(\d{1,15})(?![\p{L}\p{N}])/gu;

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it.
 * Reads no file and calls no network: the caller passes the text in.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  // Commit messages, branch names and pull request titles are all read the same way.
  void kind;
  return { ...readTicketIds(text), lines: [] };
}

function readTicketIds(text: string): Pick<ParsedArtifact, 'ids' | 'problems'> {
  const ids: ArtifactId[] = [];
  const problems: Problem[] = [];
  for (const match of text.matchAll(TICKET_ID_CANDIDATE)) {
    const [written, writtenShortName, letter, digits] = match as unknown as [
      string,
      string,
      string,
      string,
    ];
    const feature = writtenShortName.toLowerCase();
    const number = Number(digits);
    const id = `${feature}.T${number}`;
    const place = placeOf(text, match.index, written.length);

    const writeItAs = `Write it as "${id}".`;
    const defects: { code: ProblemCode; whatIsWrong: string; fix: string }[] = [];
    if (letter === 't') {
      defects.push({ code: 'ticket-id-lower-case-t', whatIsWrong: 'the T is lower-case', fix: writeItAs });
    }
    if (writtenShortName !== feature) {
      defects.push({
        code: 'ticket-id-capital-in-feature',
        whatIsWrong: 'the short name of the Feature has capital letters',
        fix: writeItAs,
      });
    }
    if (number === 0) {
      defects.push({
        code: 'ticket-id-number-zero',
        whatIsWrong: 'Tickets are numbered from 1',
        fix: 'Cite the Ticket by its own number.',
      });
    }
    if (writtenShortName.length > MAX_SHORT_NAME_LENGTH) {
      defects.push({
        code: 'ticket-id-feature-too-long',
        whatIsWrong: `the short name of a Feature has at most ${MAX_SHORT_NAME_LENGTH} characters`,
        fix: 'Cite the Feature by its short name.',
      });
    }

    if (defects.length === 0) {
      ids.push({ kind: 'ticket', id, feature, number, place });
    }
    for (const { code, whatIsWrong, fix } of defects) {
      problems.push({
        code,
        severity: 'warning',
        message: `"${written}" looks like a Ticket ID, but ${whatIsWrong}. ${fix}`,
        place,
      });
    }
  }
  return { ids, problems };
}

function placeOf(text: string, offset: number, length: number): Place {
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  const column = offset - (before.lastIndexOf('\n') + 1) + 1;
  return { line, column, length };
}
