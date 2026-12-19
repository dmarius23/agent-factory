import type { RequirementsListFacts } from './facts.js';

/** What the `Source:` line of an invented Spec says unless the project says otherwise. */
const DEFAULT_SOURCE = 'Written. Invented for the tests.';

/** A User story of the Spec of an invented Feature. Its number is the next free one of the Spec. */
export interface InventedUserStory {
  /** What the User story says. Without it, a sentence about the Feature. */
  text?: string;
  /**
   * What the `Traces to:` line under the User story names, as it is written: Requirements such as
   * `REQ-1` and legacy entry points such as `legacy:GET /invoices`. Without it, the User story
   * has no such line.
   */
  tracesTo?: string;
  /** What the `Evidence:` line under the User story says, as it is written. Without it, no such line. */
  evidence?: string;
  /** What the `Open:` line under the User story names, such as `payments.Q1`. Without it, no such line. */
  open?: string;
  /** What the `Decided by:` line under the User story names, such as `payments.Q1`. Without it, no such line. */
  decidedBy?: string;
}

/**
 * The text of the Spec of an invented Feature, written by the conventions. Without User stories of
 * its own it has one, S1, which traces to nothing. Its `Source:` line says what `source` says,
 * or that the Spec was written; with `null` the Spec has no `Source:` line.
 */
export function inventedSpecText(
  title: string,
  userStories: readonly InventedUserStory[] | undefined,
  source: string | null = DEFAULT_SOURCE,
  area?: string,
): string {
  const wish = `As a customer, I want ${title.toLowerCase()}, so that the shop works for me.`;
  const written = (userStories ?? [{}]).map((userStory, index) => {
    const lines = [
      `- S${index + 1}: ${userStory.text ?? wish}`,
      ...(userStory.evidence === undefined ? [] : [`  Evidence: ${userStory.evidence}`]),
      ...(userStory.open === undefined ? [] : [`  Open: ${userStory.open}`]),
      ...(userStory.decidedBy === undefined ? [] : [`  Decided by: ${userStory.decidedBy}`]),
      ...(userStory.tracesTo === undefined ? [] : [`  Traces to: ${userStory.tracesTo}`]),
    ];
    return lines.join('\n');
  });
  const sourceLine =
    (source === null ? '' : `Source: ${source}\n\n`) +
    (area === undefined ? '' : `Area: ${area}\n\n`);
  return `# ${title}\n\n${sourceLine}## User stories\n\n${written.join('\n')}\n`;
}

/** The requirements list of an invented project: one page of the Spec store that declares the given Requirements. */
export function inventedRequirementsList(
  site: string,
  ids: readonly string[],
): RequirementsListFacts {
  const declared = ids.map((id) => `- ${id}: What the shop must do, as ${id} states it.`);
  return {
    text: `# Requirements\n\n${declared.join('\n')}\n`,
    link: `${site}/wiki/spaces/SHOPDOCS/pages/1002`,
  };
}

/** A row of the inventory of an invented project. */
export interface InventedEntryPoint {
  /** The name as it is written in the table, spaces and all. */
  name: string;
  /** Without it, route. */
  kind?: string;
  /** The short name of the Feature it is assigned to. Without it, it is assigned to none. */
  feature?: string;
  /** The reason it is retired. Without it, it is not. */
  retired?: string;
  /** Without it, a file named after the entry point. */
  where?: string;
}

/**
 * The inventory of an invented project: its `Scanned:` line, its `Confirmed by:` line (unless it
 * is not confirmed) and a table with one row for each entry point.
 */
export function inventedInventory(
  site: string,
  entryPoints: readonly InventedEntryPoint[],
  confirmed = true,
) {
  const rows = entryPoints.map(
    ({ name, kind, feature, retired, where }) =>
      `| ${name} | ${kind ?? 'route'} | ${feature ?? ''} | ${retired ?? ''} | ${where ?? 'src/Legacy.cs'} |`,
  );
  return {
    text: [
      '# Legacy system',
      '',
      'Scanned: src/Legacy',
      ...(confirmed ? ['Confirmed by: Ion Radu, 2026-12-02'] : []),
      '',
      '| Entry point | Kind | Feature | Retired | Where in the code |',
      '| --- | --- | --- | --- | --- |',
      ...rows,
      '',
    ].join('\n'),
    version: '1',
    link: `${site}/wiki/spaces/SHOPDOCS/pages/1003`,
  };
}
