import type { LineForm, LinkingLine } from './linking-lines.js';
import { placeOf } from './text-positions.js';
import type { ArtifactFindings, ArtifactText, AreaLine, Place, Problem } from './types.js';

const VALUE_FORM = '<path pattern>, <path pattern>';

/** What is wrong with a path pattern of an Area, as the rest of a sentence. Nothing when it is fine. */
function whatIsWrongWith(pattern: string): string | undefined {
  if (pattern.startsWith('/') || pattern.includes('\\') || pattern.split('/').includes('..')) {
    return 'is not a path pattern of the repository. Write patterns relative to the root of the repository in the usual glob form, such as "src/payments/**".';
  }
  return undefined;
}

/**
 * The `Area:` line of a Spec: the path patterns of the code that its Feature owns, relative to the
 * root of the repository, in the usual glob form. A pattern that matches no file yet is fine.
 */
export const AREA: LineForm = {
  key: 'Area',
  artifacts: ['spec'],
  valueForm: VALUE_FORM,
  separator: ',',
  reportedWhereNotRead: true,
  read: (lines) => readAreaLines(lines),
};

/** An `Area` row of a header table, such as `| Area | src/payments/** |`. */
const AREA_ROW = /^([ \t]*\|[ \t]*)Area[ \t]*\|(.*?)\|?[ \t]*$/;

/** Reads the `Area` rows of the header tables of a Spec, with the same rules as the `Area:` line. */
export function readAreaRows(text: ArtifactText): ArtifactFindings {
  const { written, readable } = text;
  const found: LinkingLine[] = [];
  let lineStart = 0;
  for (const lineOfText of readable.split('\n')) {
    const row = AREA_ROW.exec(lineOfText);
    if (row !== null) {
      const [, before = '', cell = ''] = row;
      const cellStart = lineStart + lineOfText.indexOf(cell, before.length);
      const targets = [];
      let offset = 0;
      for (const slot of cell.split(',')) {
        const value = slot.trim();
        if (value !== '') {
          const start = cellStart + offset + slot.indexOf(value);
          targets.push({ written: value, place: placeOf(written, start, value.length) });
        }
        offset += slot.length + 1;
      }
      const keyStart = lineStart + before.length;
      found.push({ targets, place: placeOf(written, keyStart, 'Area'.length) });
    }
    lineStart += lineOfText.length + 1;
  }
  return readAreaLines(found);
}

function readAreaLines(found: readonly LinkingLine[]): ArtifactFindings {
  const lines: AreaLine[] = [];
  const problems: Problem[] = [];
  for (const line of found) {
    const patterns: { value: string; place: Place }[] = [];
    for (const { written, place } of line.targets) {
      const whatIsWrong = whatIsWrongWith(written);
      if (whatIsWrong === undefined) {
        patterns.push({ value: written, place });
      } else {
        problems.push({
          code: 'line-target-invalid',
          severity: 'error',
          message: `"${written}" ${whatIsWrong}`,
          place,
        });
      }
    }
    lines.push({ kind: 'area', patterns, place: line.place });
  }
  return { lines, problems };
}
