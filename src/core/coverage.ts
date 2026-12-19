import { createParser } from '../conventions/index.js';
import type { InventoryRow, Parser, parseArtifact } from '../conventions/index.js';
import type { Feature, Finding, RuleProblem } from './snapshot.js';
import type { Sources } from './facts.js';

/**
 * The state of one legacy entry point, from the first row of the table that applies: it is retired,
 * a User story of an approved Spec traces to it, a User story of a Spec that is not approved (or
 * of an edit made after the approval) traces to it, or none does.
 */
export type EntryPointState = 'retired' | 'covered' | 'in-draft' | 'gap';

/** The state of one legacy entry point assigned to a Feature. */
export interface EntryPointCoverage {
  name: string;
  state: EntryPointState;
}

/** A legacy entry point as the inventory lists it, for the lists of gaps and of unassigned entry points. */
export interface EntryPointPlace {
  name: string;
  /** The Kind column as written. */
  kind: string;
  /** The Where in the code column as written. */
  where: string;
}

/** What the coverage check finds about one Feature: its entry points, and how many are in each state. */
export interface CoverageFinding {
  /** The Feature has entry points assigned, and these are the numbers. */
  state: 'counted';
  /** Whether the result comes from an inventory that nobody has confirmed. */
  provisional: boolean;
  covered: number;
  inDraft: number;
  retired: number;
  gaps: number;
  /** How many entry points of the inventory are assigned to the Feature. */
  total: number;
  /** Covered plus retired over the total, as a whole percentage, rounded. */
  percent: number;
  /** The gaps, each with its kind and its place in the code, in the order of the inventory. */
  gapList: EntryPointPlace[];
  entryPoints: EntryPointCoverage[];
}

/**
 * What the coverage check finds about a Feature that has no entry points assigned: Unknown when
 * its Spec was extracted, so that a part of the system that was never inventoried does not look
 * covered, and Not applicable when its Spec was written or it has none. A project that has no
 * inventory has no finding at all: every Feature is Not applicable there, and nothing is reported.
 */
export interface NoEntryPointsFinding {
  state: 'unknown' | 'not-applicable';
  /** Whether the result comes from an inventory that nobody has confirmed. */
  provisional: boolean;
}

/** What the coverage check finds about one Feature. */
export type FeatureCoverage = CoverageFinding | NoEntryPointsFinding;

/** What the coverage check finds about the project as a whole. Left out when the project has no inventory. */
export interface ProjectCoverage {
  /** The entry points assigned to a Feature of the project, by state. Those of no Feature are left out. */
  covered: number;
  inDraft: number;
  retired: number;
  gaps: number;
  total: number;
  /** Covered plus retired over the total, as a whole percentage, rounded. Left out when the total is 0. */
  percent?: number;
  /** The Features that show Unknown, which the number leaves out, in the order of the Tracker. */
  unknownFeatures: string[];
  /** Whether the number comes from an inventory that nobody has confirmed. */
  provisional: boolean;
  /** What the `Scanned:` line of the inventory says. Left out when it has none. */
  scanned?: string;
  /** What the `Confirmed by:` line of the inventory says. Left out when it has none. */
  confirmedBy?: string;
  /** The entry points that are assigned to no Feature. */
  unassigned: { count: number; entryPoints: EntryPointPlace[] };
}

/**
 * Something wrong in the inventory or in the traces to it. They are warnings, as gaps are: the
 * coverage check informs and never fails the check command. The artifact is the entry point as
 * `legacy:<name>`, or the User story that traces to an entry point the inventory does not have.
 */
export type CoverageProblem = RuleProblem<
  | 'coverage-trace-to-unknown-entry-point'
  | 'coverage-entry-point-of-unknown-feature'
  | 'coverage-entry-point-twice'
  | 'coverage-entry-point-kind-unknown'
  | 'coverage-covered-by-another-feature'
>;

/** The key under which the coverage check puts its finding on a Feature. */
const BY = 'coverage';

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

const KINDS = ['route', 'screen', 'batch job', 'report', 'command', 'other'];

interface Coverage {
  findings: ({ feature: string } & Finding)[];
  problems: CoverageProblem[];
  project: ProjectCoverage | undefined;
}

/**
 * Compares the inventory of legacy entry points with the User stories of the Specs. Nothing is
 * stored and nothing is changed: a gap puts no mark on the Feature and blocks nothing.
 */
export function coverageOf(
  inventory: Sources['specStore']['inventory'],
  features: readonly Feature[],
  parse: (text: string, link: string) => ReturnType<typeof parseArtifact>,
): Coverage {
  if (inventory === undefined) return { findings: [], problems: [], project: undefined };
  const problems: CoverageProblem[] = [];
  const problem = (
    code: CoverageProblem['code'],
    artifact: string,
    link: string,
    message: string,
  ) => problems.push({ code, severity: 'warning', artifact, message, link });

  const live = new Set(
    features.filter(({ status }) => status !== 'dropped').map(({ name }) => name),
  );
  const known = new Set(features.map(({ name }) => name));
  const seen = new Set<string>();
  const rows: InventoryRow[] = [];
  const parsed = parse(inventory.text, inventory.link);
  const lineValue = (key: string) => {
    for (const line of parsed.lines) {
      if (line.kind === 'registered' && line.key === key) return line.targets[0]?.value;
    }
    return undefined;
  };
  const scanned = lineValue('Scanned');
  const confirmedBy = lineValue('Confirmed by');
  const provisional = confirmedBy === undefined;
  for (const row of parsed.lines) {
    if (row.kind !== 'inventory-row') continue;
    const id = `legacy:${row.entryPoint}`;
    if (seen.has(row.entryPoint)) {
      problem(
        'coverage-entry-point-twice',
        id,
        inventory.link,
        `The inventory has more than one row named "${row.entryPoint}". Names are unique: remove the duplicate row, or give it the name the code has.`,
      );
      continue;
    }
    seen.add(row.entryPoint);
    rows.push(row);
    if (!KINDS.includes(row.entryKind.toLowerCase())) {
      problem(
        'coverage-entry-point-kind-unknown',
        id,
        inventory.link,
        `The kind "${row.entryKind}" of ${row.entryPoint} is not in the list. Write one of ${KINDS.slice(0, -1).join(', ')} or ${KINDS.at(-1)}.`,
      );
    }
    if (row.feature !== '' && !live.has(row.feature)) {
      problem(
        'coverage-entry-point-of-unknown-feature',
        id,
        inventory.link,
        `${row.entryPoint} is assigned to "${row.feature}", which is ${known.has(row.feature) ? 'a dropped Feature' : 'not a Feature of the project'}, so it shows under no Feature. Assign it to a Feature of the project, or retire it with a reason.`,
      );
    }
  }

  // Who traces to each entry point: the User stories of the approved Specs, and of the others.
  const approved = new Map<string, string[]>();
  const notApproved = new Map<string, string[]>();
  for (const feature of features) {
    const into = feature.specApproval?.ofCurrentVersion === true ? approved : notApproved;
    for (const userStory of feature.userStories) {
      for (const target of new Set(userStory.legacyEntryPoints)) {
        const name = target.slice('legacy:'.length).trim();
        if (!seen.has(name)) {
          problem(
            'coverage-trace-to-unknown-entry-point',
            userStory.id,
            userStory.link,
            `${userStory.id} traces to ${target}, and the inventory has no entry point with that name. Correct the name in the "Traces to:" line, or add the entry point to the inventory.`,
          );
          continue;
        }
        into.set(name, [...(into.get(name) ?? []), userStory.id]);
      }
    }
  }

  const stateOf = (row: InventoryRow): EntryPointState => {
    if (row.retired !== '') return 'retired';
    if (approved.has(row.entryPoint)) return 'covered';
    return notApproved.has(row.entryPoint) ? 'in-draft' : 'gap';
  };
  const placeOf = (row: InventoryRow): EntryPointPlace => ({
    name: row.entryPoint,
    kind: row.entryKind,
    where: row.where,
  });

  for (const row of rows) {
    const covering = approved.get(row.entryPoint) ?? [];
    if (stateOf(row) !== 'covered' || row.feature === '' || !live.has(row.feature)) continue;
    if (covering.some((id) => id.startsWith(`${row.feature}/`))) continue;
    problem(
      'coverage-covered-by-another-feature',
      `legacy:${row.entryPoint}`,
      inventory.link,
      `${row.entryPoint} is assigned to ${row.feature} and is covered only by ${covering.join(', ')}, of another Feature. It counts as covered. Assign it to the Feature of that User story, or trace to it from a User story of ${row.feature}.`,
    );
  }

  const unknownFeatures: string[] = [];
  const findings = features.flatMap((feature): ({ feature: string } & Finding)[] => {
    if (!live.has(feature.name)) return [];
    const own = rows.filter((row) => row.feature === feature.name);
    if (own.length === 0) {
      const extracted = feature.specSource?.origin === 'extracted';
      if (extracted) unknownFeatures.push(feature.name);
      const content: NoEntryPointsFinding = {
        state: extracted ? 'unknown' : 'not-applicable',
        provisional,
      };
      return [{ feature: feature.name, by: BY, content }];
    }
    const states = own.map((row) => ({ row, state: stateOf(row) }));
    const count = (state: EntryPointState) => states.filter((s) => s.state === state).length;
    const content: CoverageFinding = {
      state: 'counted',
      provisional,
      covered: count('covered'),
      inDraft: count('in-draft'),
      retired: count('retired'),
      gaps: count('gap'),
      total: own.length,
      percent: Math.round(((count('covered') + count('retired')) / own.length) * 100),
      gapList: states.filter((s) => s.state === 'gap').map(({ row }) => placeOf(row)),
      entryPoints: states.map(({ row, state }) => ({ name: row.entryPoint, state })),
    };
    return [{ feature: feature.name, by: BY, content }];
  });
  const unassigned = rows.filter((row) => row.feature === '').map(placeOf);
  const counted = findings.flatMap(({ content }) =>
    (content as FeatureCoverage).state === 'counted' ? [content as CoverageFinding] : [],
  );
  const sum = (field: 'covered' | 'inDraft' | 'retired' | 'gaps' | 'total') =>
    counted.reduce((all, one) => all + one[field], 0);
  const total = sum('total');
  return {
    findings,
    problems,
    project: {
      covered: sum('covered'),
      inDraft: sum('inDraft'),
      retired: sum('retired'),
      gaps: sum('gaps'),
      total,
      ...(total === 0
        ? {}
        : { percent: Math.round(((sum('covered') + sum('retired')) / total) * 100) }),
      unknownFeatures,
      provisional,
      ...(scanned === undefined ? {} : { scanned }),
      ...(confirmedBy === undefined ? {} : { confirmedBy }),
      unassigned: { count: unassigned.length, entryPoints: unassigned },
    },
  };
}
