import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerConfluenceSource, registerJiraSource, replayFetch } from '../stores/index.js';
import type { Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const read = (name: string): Recording =>
  JSON.parse(
    readFileSync(new URL(`../stores/recordings/${name}`, import.meta.url), 'utf8'),
  ) as Recording;
const jira = read('jira-af-search.json');
const confluence = read('confluence-agentfacto-specs.json');
const epicHistory = read('jira-af-epic-history.json');

/** The Project configuration of this repository: Jira, Confluence and GitHub. */
const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };

async function status(feature: string) {
  const sources = createSourceRegistry();
  registerJiraSource(sources, { fetch: replayFetch(jira), environment, pageSize: 5 });
  registerConfluenceSource(sources, {
    fetch: replayFetch({
      ...confluence,
      exchanges: [...confluence.exchanges, ...epicHistory.exchanges],
    }),
    environment,
    pageSize: 2,
  });
  sources.register('code', 'github', () => ({ facts: {} }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status', feature],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status <feature> with the approvals read from the history of the Epics', () => {
  it.each([
    {
      feature: 'stores',
      lines: [
        '  Spec: version 4 approved by Ion Radu on 2026-12-10 at 22:04 UTC',
        '  Breakdown: approved by Ana Pop on 2026-12-19 at 11:19 UTC',
      ],
    },
    {
      feature: 'core',
      lines: [
        '  Spec: version 1 approved by Ion Radu on 2026-12-06 at 13:05 UTC, edited since',
        '  Breakdown: not approved',
      ],
    },
  ])('prints who approved $feature, when and in which version', async ({ feature, lines }) => {
    const { exitCode, printed, errors } = await status(feature);

    expect(errors).toEqual(['Read 5 Tickets...', 'Read 10 Tickets...', 'Read 15 Tickets.']);
    expect(exitCode).toBe(0);
    expect(printed).toEqual(expect.arrayContaining(lines));
  });
});
