import { readNumberedId } from './id-forms.js';
import { placeOf } from './text-positions.js';
import type { AcceptedCommitLine, ArtifactFindings, ArtifactText, Problem } from './types.js';

const COMMIT = /^[0-9a-f]{7,40}$/i;
const MESSAGE =
  'is not a line of the accepted-commits file. Write one line for each accepted commit, as "<commit> <Ticket ID>", such as "4f2a9c1 payments.T7", or as "<commit> none: <reason>", with the full ID of the commit or at least its first seven characters.';

/**
 * Reads the accepted-commits file: one line for each acceptance, `<commit> payments.T7` for a
 * commit that belongs to a Ticket and `<commit> none: <reason>` for one that needs none. Blank
 * lines, headings and quoted lines are skipped; any other line that cannot be read is a problem.
 */
export function readAcceptedCommits(text: ArtifactText): ArtifactFindings {
  const { written } = text;
  const lines: AcceptedCommitLine[] = [];
  const problems: Problem[] = [];
  let lineStart = 0;
  for (const lineOfText of written.split('\n')) {
    const trimmed = lineOfText.trim();
    const offset = lineStart + lineOfText.indexOf(trimmed);
    lineStart += lineOfText.length + 1;
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('>')) continue;
    const place = placeOf(written, offset, trimmed.length);
    const read = readLine(trimmed.replace(/^[-*][ \t]+/, ''), place);
    if (read === undefined) {
      problems.push({
        code: 'accepted-commit-unreadable',
        severity: 'warning',
        message: `"${trimmed}" ${MESSAGE}`,
        place,
      });
    } else {
      lines.push(read);
    }
  }
  return { lines, problems };
}

function readLine(
  text: string,
  place: AcceptedCommitLine['place'],
): AcceptedCommitLine | undefined {
  const [commit = '', ...rest] = text.split(/[ \t]+/);
  if (!COMMIT.test(commit) || rest.length === 0) return undefined;
  if (rest[0] === 'none:') {
    const reason = rest.slice(1).join(' ');
    return reason === '' ? undefined : { kind: 'accepted-commit', commit, reason, place };
  }
  const id = rest.length === 1 ? readNumberedId('ticket', rest[0] ?? '') : undefined;
  if (id?.feature === undefined) return undefined;
  const { feature, number } = id;
  return {
    kind: 'accepted-commit',
    commit,
    ticket: `${feature}.T${number}`,
    feature,
    place,
  };
}
