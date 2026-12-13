import { readNumberedId } from './id-forms.js';
import { firstLineOf, placeOf } from './text-positions.js';
import type { ArtifactFindings, ArtifactText } from './types.js';

/** What differs between the two artifacts that open with their own ID: a Ticket and a Question. */
interface OpeningIdForm {
  kind: 'ticket' | 'question';
  letter: 'T' | 'Q';
  artifact: 'Ticket' | 'Question';
  example: string;
  problemCode: 'ticket-first-line-not-id' | 'question-first-line-not-id';
}

const TICKET: OpeningIdForm = {
  kind: 'ticket',
  letter: 'T',
  artifact: 'Ticket',
  example: 'payments.T3',
  problemCode: 'ticket-first-line-not-id',
};

const QUESTION: OpeningIdForm = {
  kind: 'question',
  letter: 'Q',
  artifact: 'Question',
  example: 'payments.Q2',
  problemCode: 'question-first-line-not-id',
};

/** Reads the Ticket ID that opens the text of a Ticket. */
export function readTicket(text: ArtifactText): ArtifactFindings {
  return readOpeningId(text, TICKET);
}

/** Reads the Question ID that opens the text of a Question. */
export function readQuestion(text: ArtifactText): ArtifactFindings {
  return readOpeningId(text, QUESTION);
}

/** The first line is read as it is written: an ID inside code is not the ID of the artifact. */
function readOpeningId(
  { written: text }: ArtifactText,
  { kind, letter, artifact, example, problemCode }: OpeningIdForm,
): ArtifactFindings {
  const { content, offset } = firstLineOf(text);
  const place = placeOf(text, offset, content.length);
  const { feature, number } = readNumberedId(kind, content) ?? {};
  if (feature === undefined || number === undefined) {
    return {
      ids: [],
      problems: [
        {
          code: problemCode,
          severity: 'error',
          message: `A ${artifact} opens with its ${artifact} ID alone on the first line, for example "${example}": the short name of its Feature, a dot, a capital ${letter} and a number from 1. Write it as the first line.`,
          place,
        },
      ],
    };
  }
  return {
    ids: [{ kind, id: `${feature}.${letter}${number}`, feature, number, place }],
    problems: [],
  };
}
