import { createParser } from '../conventions/index.js';
import type { InventoryRow, Parser, parseArtifact } from '../conventions/index.js';
import type { Feature } from './snapshot.js';
import type { CoverageProblem, EntryPointPlace } from './coverage-types.js';

/** The two lines above the table of the inventory. The value of each is the whole text after the key. */
const INVENTORY_LINES = [
  { key: 'Scanned', valueForm: '<parts of the legacy code>' },
  { key: 'Confirmed by', valueForm: '<name>, <date>' },
] as const;

/** A parser that reads the lines above the table of the inventory, as well as the table. */
export function inventoryParser(): Parser {
  const parser = createParser();
  for (const { key, valueForm } of INVENTORY_LINES) {
    parser.registerLine({ key, artifacts: ['inventory'], valueForm, separator: 'none' });
  }
  return parser;
}

/** The kinds of entry point that the inventory knows. */
const KINDS = ['route', 'screen', 'batch job', 'report', 'command', 'other'] as const;

/** What a problem found in the inventory or in the traces to it needs to be reported. */
export type ReportProblem = (
  code: CoverageProblem['code'],
  artifact: string,
  link: string,
  message: string,
) => void;

/** The inventory as the coverage check reads it. */
export interface InventoryRead {
  /** The rows, without the repeated ones, in the order of the inventory. */
  rows: InventoryRow[];
  /** What the `Scanned:` line says. Undefined when it has none. */
  scanned: string | undefined;
  /** What the `Confirmed by:` line says. Undefined when it has none or when it is empty. */
  confirmedBy: string | undefined;
}

/** Reads the rows and the two lines of the inventory, and reports what is wrong with the rows. */
export function readInventory(
  parsed: ReturnType<typeof parseArtifact>,
  link: string,
  features: readonly Feature[],
  report: ReportProblem,
): InventoryRead {
  const live = new Set(
    features.filter(({ status }) => status !== 'dropped').map(({ name }) => name),
  );
  const known = new Set(features.map(({ name }) => name));
  const lineValue = (key: string): string | undefined => {
    for (const line of parsed.lines) {
      if (line.kind === 'registered' && line.key === key) {
        const value = line.targets[0]?.value.trim();
        return value === '' ? undefined : value;
      }
    }
    return undefined;
  };
  const seen = new Set<string>();
  const rows: InventoryRow[] = [];
  for (const row of parsed.lines) {
    if (row.kind !== 'inventory-row') continue;
    const id = `legacy:${row.entryPoint}`;
    if (seen.has(row.entryPoint)) {
      report(
        'coverage-entry-point-twice',
        id,
        link,
        `The inventory has more than one row named "${row.entryPoint}". Names are unique: remove the duplicate row, or give it the name the code has.`,
      );
      continue;
    }
    seen.add(row.entryPoint);
    rows.push(row);
    if (!KINDS.some((kind) => kind === row.entryKind.toLowerCase())) {
      report(
        'coverage-entry-point-kind-unknown',
        id,
        link,
        `The kind "${row.entryKind}" of ${row.entryPoint} is not in the list. Write one of ${KINDS.slice(0, -1).join(', ')} or ${KINDS.at(-1)}.`,
      );
    }
    if (row.feature !== '' && !live.has(row.feature)) {
      report(
        'coverage-entry-point-of-unknown-feature',
        id,
        link,
        `${row.entryPoint} is assigned to "${row.feature}", which is ${known.has(row.feature) ? 'a dropped Feature' : 'not a Feature of the project'}, so it shows under no Feature. Assign it to a Feature of the project, or retire it with a reason.`,
      );
    }
  }
  return { rows, scanned: lineValue('Scanned'), confirmedBy: lineValue('Confirmed by') };
}

/** The place of a row in the lists of gaps and of unassigned entry points. */
export function placeOf(row: InventoryRow): EntryPointPlace {
  return { name: row.entryPoint, kind: row.entryKind, where: row.where };
}
