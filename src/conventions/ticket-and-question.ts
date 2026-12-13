import { readOwnId } from './id-forms.js';
import { firstLineOf, placeOf } from './text.js';
import type { ArtifactFindings } from './types.js';

/** How an artifact that opens with its own ID is read: a Ticket or a Question. */
interface OwnIdLine {
  kind: 'ticket' | 'question';
  letter: 'T' | 'Q';
  artifact: 'Ticket' | 'Question';
  example: string;
  missing: 'ticket-id-line-missing' | 'question-id-line-missing';
}

const TICKET: OwnIdLine = {
  kind: 'ticket',
  letter: 'T',
  artifact: 'Ticket',
  example: 'payments.T3',
  missing: 'ticket-id-line-missing',
};

const QUESTION: OwnIdLine = {
  kind: 'question',
  letter: 'Q',
  artifact: 'Question',
  example: 'payments.Q2',
  missing: 'question-id-line-missing',
};

/** Reads the Ticket ID that opens the text of a Ticket. */
export function readTicket(text: string): ArtifactFindings {
  return readOwnIdLine(text, TICKET);
}

/** Reads the Question ID that opens the text of a Question. */
export function readQuestion(text: string): ArtifactFindings {
  return readOwnIdLine(text, QUESTION);
}

function readOwnIdLine(
  text: string,
  { kind, letter, artifact, example, missing }: OwnIdLine,
): ArtifactFindings {
  const { content, offset } = firstLineOf(text);
  const id = readOwnId(content, letter);
  if (id === undefined) {
    return {
      ids: [],
      problems: [
        {
          code: missing,
          severity: 'error',
          message: `A ${artifact} opens with its ${artifact} ID alone on the first line, for example "${example}". Add it as the first line.`,
          place: { line: 1, column: 1, length: 0 },
        },
      ],
    };
  }
  return {
    ids: [
      {
        kind,
        id: `${id.feature}.${letter}${id.number}`,
        ...id,
        place: placeOf(text, offset, content.length),
      },
    ],
    problems: [],
  };
}
