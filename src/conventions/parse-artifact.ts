/** The kinds of artifact whose text the parser reads. */
export type ArtifactKind = 'commit-message' | 'branch-name' | 'pull-request-title';

/** Where something stands in the text. Lines and columns count from 1. */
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

export type ArtifactId = TicketId;

/** A line that links artifacts, such as `Traces to:`. No kind of artifact read so far carries one. */
export interface ArtifactLine {
  key: string;
  value: string;
  place: Place;
}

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
  | 'ticket-id-wrong-separator'
  | 'ticket-id-number-zero'
  | 'ticket-id-feature-too-long';

export interface ParsedArtifact {
  ids: ArtifactId[];
  lines: ArtifactLine[];
  problems: Problem[];
}

const MAX_SHORT_NAME_LENGTH = 40;

/**
 * Anything shaped like a Ticket ID, valid or nearly valid: a short name, a separator, the letter T
 * and a number. Each match is then judged in `readTicketIds`.
 */
const TICKET_ID_CANDIDATE = /(?<![A-Za-z0-9-])([A-Za-z][A-Za-z0-9-]*)([./_:-])([Tt])(\d+)(?![A-Za-z0-9])/g;

/**
 * Turns the text of an artifact into the IDs and lines it carries and the problems found in it.
 * Reads no file and calls no network: the caller passes the text in.
 */
export function parseArtifact(text: string, kind: ArtifactKind): ParsedArtifact {
  void kind;
  return { ...readTicketIds(text), lines: [] };
}

function readTicketIds(text: string): Pick<ParsedArtifact, 'ids' | 'problems'> {
  const ids: ArtifactId[] = [];
  const problems: Problem[] = [];
  for (const match of text.matchAll(TICKET_ID_CANDIDATE)) {
    const [written, shortName, separator, letter, digits] = match as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    const feature = shortName.toLowerCase();
    const number = Number(digits);
    const id = `${feature}.T${number}`;
    const place = placeOf(text, match.index, written.length);

    const writeItAs = `Write it as "${id}".`;
    const wrong: { code: ProblemCode; whatIsWrong: string; fix: string }[] = [];
    if (separator !== '.') {
      wrong.push({
        code: 'ticket-id-wrong-separator',
        whatIsWrong: `the short name and the number are joined by "${separator}" and not by a dot`,
        fix: writeItAs,
      });
    }
    if (letter === 't') {
      wrong.push({ code: 'ticket-id-lower-case-t', whatIsWrong: 'the T is lower-case', fix: writeItAs });
    }
    if (shortName !== feature) {
      wrong.push({
        code: 'ticket-id-capital-in-feature',
        whatIsWrong: 'the short name of the Feature has capital letters',
        fix: writeItAs,
      });
    }
    if (number === 0) {
      wrong.push({
        code: 'ticket-id-number-zero',
        whatIsWrong: 'Tickets are numbered from 1',
        fix: 'Cite the Ticket by its own number.',
      });
    }
    if (shortName.length > MAX_SHORT_NAME_LENGTH) {
      wrong.push({
        code: 'ticket-id-feature-too-long',
        whatIsWrong: `the short name of a Feature has at most ${MAX_SHORT_NAME_LENGTH} characters`,
        fix: 'Cite the Feature by its short name.',
      });
    }

    const [only, ...more] = wrong;
    if (only === undefined) {
      ids.push({ kind: 'ticket', id, feature, number, place });
    } else if (more.length === 0) {
      // A near miss differs from a Ticket ID in one way. Text that differs in more is other text.
      problems.push({
        code: only.code,
        severity: 'warning',
        message: `"${written}" looks like a Ticket ID, but ${only.whatIsWrong}. ${only.fix}`,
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
