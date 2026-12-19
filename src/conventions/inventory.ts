import { placeOf } from './text-positions.js';
import type { ArtifactFindings, ArtifactText, InventoryRow } from './types.js';

/** The columns of the inventory table, by the name of their header cell. */
const COLUMNS = {
  'entry point': 'entryPoint',
  kind: 'entryKind',
  feature: 'feature',
  retired: 'retired',
  'where in the code': 'where',
} as const;

type Column = (typeof COLUMNS)[keyof typeof COLUMNS];

/** The cells of a table row, without the bars at its ends and without the spaces around each cell. */
function cellsOf(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

const SEPARATOR_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A name written in code, such as `GET /invoices`, is the name without the backticks. */
function withoutCodeMarks(cell: string): string {
  const inCode = /^`([^`]*)`$/.exec(cell);
  return inCode === null ? cell : (inCode[1] ?? '').trim();
}

/**
 * Reads the inventory of legacy entry points: the table whose header names the columns Entry
 * point, Kind, Feature, Retired and Where in the code, in any order. Each row below the header
 * is one entry point. Names are kept exactly as written, apart from the spaces around them.
 */
export function readInventory(text: ArtifactText): ArtifactFindings {
  const { written } = text;
  const rows: InventoryRow[] = [];
  let columns: Column[] | undefined;
  let lineStart = 0;
  for (const lineOfText of written.split('\n')) {
    const trimmed = lineOfText.trim();
    const offset = lineStart + lineOfText.indexOf(trimmed);
    lineStart += lineOfText.length + 1;
    if (!trimmed.startsWith('|')) {
      columns = undefined;
      continue;
    }
    if (columns === undefined) {
      const header = cellsOf(trimmed).map(
        (cell) => COLUMNS[cell.toLowerCase() as keyof typeof COLUMNS],
      );
      columns = header.includes('entryPoint') ? (header as Column[]) : undefined;
      continue;
    }
    if (SEPARATOR_ROW.test(trimmed)) continue;
    const cells = cellsOf(trimmed);
    const value = (column: Column): string => cells[columns!.indexOf(column)] ?? '';
    const entryPoint = withoutCodeMarks(value('entryPoint'));
    if (entryPoint === '') continue;
    rows.push({
      kind: 'inventory-row',
      entryPoint,
      entryKind: value('entryKind'),
      feature: value('feature'),
      retired: value('retired'),
      where: value('where'),
      place: placeOf(written, offset, trimmed.length),
    });
  }
  return { lines: rows };
}
