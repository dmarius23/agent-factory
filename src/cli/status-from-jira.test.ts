import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerJiraSource, replayFetch } from '../stores/index.js';
import type { Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const recording = JSON.parse(
  readFileSync(new URL('../stores/recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

/** The Project configuration of this repository: Jira, Confluence and GitHub. */
const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };

async function status(variables: Record<string, string>, ...args: string[]) {
  const sources = createSourceRegistry();
  registerJiraSource(sources, {
    fetch: replayFetch(recording),
    environment: variables,
    pageSize: 5,
  });
  // The Spec store and the code have no source yet: they are read as holding nothing.
  sources.register('spec-store', 'confluence', () => ({ facts: {} }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status on the Project configuration of this repository, with recorded answers', () => {
  it('prints the Features of this project, read from Jira', async () => {
    const { exitCode, printed, errors } = await status(environment);

    expect(errors).toEqual(['Read 5 Tickets...', 'Read 10 Tickets...', 'Read 15 Tickets.']);
    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'conventions  Spec in progress',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      '  Waited for by core',
      '  conventions.T1  Unknown  Read IDs and lines',
      'core         Spec in progress [Blocked]',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      '  Waits for conventions at spec-approved (Spec in progress)',
      '  Waited for by stores',
      '  core.T1  Unknown  Work out the Feature status',
      'stores       Needs info [Blocked]',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      '  Waits for core at spec-approved (Spec in progress)',
      '  stores.T1  ready-for-agent  Read Features and Tickets from Jira',
      '  stores.T2  needs-triage     Read Questions and blockers',
      '  stores.T3  needs-triage     Read Specs from Confluence',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
      '',
      'Dropped, left out of every count:',
      'payments     Dropped',
      '  Acts next: nobody',
    ]);
  });

  it('says what to set and shows Unknown when the Atlassian credentials are missing, without a stack trace', async () => {
    const { exitCode, printed, errors } = await status({});

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed.slice(0, 1)).toEqual([
      'Note: the Tracker could not be read: No Atlassian credential: ATLASSIAN_EMAIL is not set. Set ATLASSIAN_EMAIL to your Atlassian email and ATLASSIAN_API_TOKEN to a personal API token (id.atlassian.com, Security, API tokens), outside the repository. What needs it shows Unknown.',
    ]);
  });

  it('prints the same Features as JSON', async () => {
    const { printed } = await status(environment, '--json');

    const snapshot = JSON.parse(printed.join('\n')) as { features: { name: string }[] };
    expect(snapshot.features.map(({ name }) => name)).toEqual(['conventions', 'core', 'stores']);
  });
});
