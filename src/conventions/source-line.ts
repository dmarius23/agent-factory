import type { LineForm } from './linking-lines.js';
import { placeOf } from './text-positions.js';
import type {
  ArtifactFindings,
  ArtifactText,
  Place,
  Problem,
  SourceLine,
  SourceRepository,
} from './types.js';

const ORIGIN_WORDS = /^(Extracted|Written)(?![A-Za-z])/;

/** `legacy-billing@4f2a9c1 (src/Invoices, src/Jobs)`: a repository, the commit that was read, and the paths. */
const REPOSITORY = /^([A-Za-z0-9][\w.\-/]*)@([0-9A-Za-z][\w.-]*)(?:\s*\(([^()]*)\))?$/;

/** The `Source:` line of a Spec: whether it was extracted or written, and what it was extracted from. */
export const SOURCE: LineForm = {
  key: 'Source',
  artifacts: ['spec'],
  valueForm: 'Written or Extracted from <repository>@<commit> (<path>, <path>); <document>',
  separator: 'none',
  reportedWhereNotRead: false,
  read: (lines) =>
    readSourceLines(lines.map(({ targets, place }) => ({ value: targets[0], place }))),
};

/** A `Source` row of a header table, such as `| Source | Written. |`. */
const SOURCE_ROW = /^([ \t]*\|[ \t]*)Source[ \t]*\|(.*?)\|?[ \t]*$/;

/** Reads the `Source` rows of the header tables of a Spec, with the same rules as the `Source:` line. */
export function readSourceRows(text: ArtifactText): ArtifactFindings {
  const { written, readable } = text;
  const rows: { value: { written: string; place: Place } | undefined; place: Place }[] = [];
  let lineStart = 0;
  for (const lineOfText of readable.split('\n')) {
    const row = SOURCE_ROW.exec(lineOfText);
    if (row !== null) {
      const [, before = '', cell = ''] = row;
      const value = cell.trim();
      const keyStart = lineStart + before.length;
      const valueStart = lineStart + lineOfText.indexOf(cell, before.length) + cell.indexOf(value);
      const end = value === '' ? keyStart + 'Source'.length : valueStart + value.length;
      const place = placeOf(written, keyStart, end - keyStart);
      rows.push({
        value:
          value === ''
            ? undefined
            : { written: value, place: placeOf(written, valueStart, value.length) },
        place,
      });
    }
    lineStart += lineOfText.length + 1;
  }
  return readSourceLines(rows);
}

function readSourceLines(
  found: readonly { value: { written: string; place: Place } | undefined; place: Place }[],
): ArtifactFindings {
  const lines: SourceLine[] = [];
  const problems: Problem[] = [];
  for (const { value, place } of found) {
    if (value === undefined) continue; // a missing value is reported with the other lines
    const origin = ORIGIN_WORDS.exec(value.written)?.[1];
    if (origin === undefined) {
      problems.push({
        code: 'source-line-unreadable',
        severity: 'warning',
        message: `The Source line "${value.written}" starts with neither "Written" nor "Extracted". Start it with "Written", or with "Extracted from <repository>@<commit> (<path>, <path>); <document>" for a Spec that was extracted.`,
        place,
      });
      continue;
    }
    if (origin === 'Written') {
      lines.push({ kind: 'source', origin: 'written', repositories: [], documents: [], place });
      continue;
    }
    const { repositories, documents } = readOrigins(value.written.slice(origin.length));
    lines.push({ kind: 'source', origin: 'extracted', repositories, documents, place });
    if (repositories.length === 0 && documents.length === 0) {
      problems.push({
        code: 'source-extracted-without-origin',
        severity: 'warning',
        message:
          'The "Source:" line of this extracted Spec says nothing about what it was extracted from. Name each repository with its commit and the paths that were read, such as "legacy-billing@4f2a9c1 (src/Invoices)", and each document, separated by semicolons.',
        place,
      });
    }
  }
  return { lines, problems };
}

/** What follows `Extracted`: an optional `from`, then repositories and documents separated by semicolons. */
function readOrigins(afterTheWord: string): {
  repositories: SourceRepository[];
  documents: string[];
} {
  const repositories: SourceRepository[] = [];
  const documents: string[] = [];
  const items = splitOutsideBrackets(afterTheWord.replace(/^\s*(?:from(?![A-Za-z]))?/, ''));
  for (const item of items) {
    const repository = REPOSITORY.exec(item);
    if (repository === null) {
      documents.push(item);
    } else {
      const [, name = '', commit = '', paths = ''] = repository;
      repositories.push({
        name,
        commit,
        paths: paths
          .split(',')
          .map((path) => path.trim())
          .filter((path) => path !== ''),
      });
    }
  }
  return { repositories, documents };
}

/** Splits at semicolons that stand outside round brackets. Empty items are left out. */
function splitOutsideBrackets(value: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of value) {
    if (character === '(') depth += 1;
    if (character === ')') depth = Math.max(0, depth - 1);
    if (character === ';' && depth === 0) {
      items.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  items.push(current);
  return items.map((item) => item.trim()).filter((item) => item !== '');
}
