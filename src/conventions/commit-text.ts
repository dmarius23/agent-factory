import { MAX_SHORT_NAME_LENGTH } from './id-forms.js';
import { placeOf } from './text.js';
import type { ArtifactFindings, Problem, ProblemCode, TicketId } from './types.js';

/**
 * Anything shaped like a Ticket ID, valid or nearly valid: a short name, a dot, the letter T and a
 * number. It has to stand on its own: not as the end of a longer word or of a dotted name, and not
 * followed by more letters or digits. Each match is then judged in `readCommitText`.
 *
 * The number is capped at 15 digits so that it is always exact as a JavaScript number.
 */
const TICKET_ID_CANDIDATE =
  /(?<![\p{L}\p{N}.-])([A-Za-z][A-Za-z0-9-]*)\.([Tt])(\d{1,15})(?![\p{L}\p{N}])/gu;

/** Reads the Ticket IDs cited in a commit message, a branch name or a pull request title. */
export function readCommitText(text: string): ArtifactFindings {
  const ids: TicketId[] = [];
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
