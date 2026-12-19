import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerConfluenceSource, replayFetch } from '../stores/index.js';
import type { Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const recording = JSON.parse(
  readFileSync(
    new URL('../stores/recordings/confluence-agentfacto-specs.json', import.meta.url),
    'utf8',
  ),
) as Recording;

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

async function run(environment: Record<string, string>, ...args: string[]) {
  const sources = createSourceRegistry();
  registerConfluenceSource(sources, { fetch: replayFetch(recording), environment, pageSize: 2 });
  sources.register('tracker', 'jira', () => ({ facts: {} }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    args,
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory with the Confluence store and recorded answers', () => {
  it('reports the Spec store as unreadable, naming the missing credential, when there is none', async () => {
    const { printed, errors } = await run({}, 'status');

    expect([...printed, ...errors].join('\n')).toContain('ATLASSIAN_EMAIL is not set');
  });

  it('reads the Spec store without a problem when the credentials are there', async () => {
    const { printed, errors } = await run(
      { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
      'status',
    );

    expect([...printed, ...errors].join('\n')).not.toContain('ATLASSIAN_');
  });
});
