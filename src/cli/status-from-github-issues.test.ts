import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerGitHubIssuesSource, replayFetch } from '../stores/index.js';
import type { Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const recording = JSON.parse(
  readFileSync(
    new URL('../stores/recordings/github-acme-shop-issues.json', import.meta.url),
    'utf8',
  ),
) as Recording;

const fromRepository = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

/** The Project configuration of this repository, with the Tracker on GitHub Issues and triage labels as names. */
const readFile = (path: string): string | undefined => {
  if (path === 'docs/agents/issue-tracker.md') {
    return [
      '---',
      'tracker:',
      '  kind: github-issues',
      '  repository: acme/shop',
      'spec-store:',
      '  kind: repository-files',
      '  folder: docs/specs',
      'code:',
      '  git-host: github',
      '  repository: acme/shop',
      '  default-branch: main',
      '---',
    ].join('\n');
  }
  if (path === 'docs/agents/triage-labels.md') {
    return [
      '---',
      'ticket-statuses:',
      ...[
        'needs-triage',
        'needs-info',
        'ready-for-agent',
        'ready-for-human',
        'wontfix',
        'in-build',
        'in-review',
        'done',
      ].map((name) => `  ${name}: ${name}`),
      'question-statuses:',
      '  open: Open',
      '  answered: Answered',
      '  closed: Closed',
      '---',
    ].join('\n');
  }
  return fromRepository(path);
};

async function status(environment: Record<string, string>) {
  const sources = createSourceRegistry();
  registerGitHubIssuesSource(sources, {
    fetch: replayFetch(recording),
    environment,
    loginToken: async () => undefined,
  });
  sources.register('spec-store', 'repository-files', () => ({ facts: {} }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status with the Tracker on GitHub Issues, with recorded answers', () => {
  it('prints the Features and their Tickets read from the issues, and the dropped one apart', async () => {
    const { exitCode, printed, errors } = await status({ GH_TOKEN: 'ghp-1' });

    expect(errors).toEqual([]);
    expect(exitCode).toBe(0);
    expect(printed.join('\n')).toContain('stores.T1  ready-for-agent  Read Features');
    expect(printed.join('\n')).toContain('Dropped, left out of every count:\npayments');
  });

  it('says what to set when there is no GitHub credential, without a stack trace', async () => {
    const { exitCode, printed, errors } = await status({});

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed[0]).toContain('Note: the Tracker could not be read: No GitHub credential');
  });
});
