import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  environmentWithCredentialsFile,
  registerCodeSource,
  registerConfluenceSource,
  registerJiraSource,
  replayFetch,
} from '../stores/index.js';
import type { HttpFetch, Recording } from '../stores/index.js';
import { gitIn, isGitIgnoredIn } from './local-machine.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const confluenceRecording = JSON.parse(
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

const TOKEN = 'tok-SECRET-1234';
const GITHUB_TOKEN = 'ghp-SECRET-5678';
const environment = {
  ATLASSIAN_EMAIL: 'ana@example.com',
  ATLASSIAN_API_TOKEN: TOKEN,
  GH_TOKEN: GITHUB_TOKEN,
};
const basic = Buffer.from(`ana@example.com:${TOKEN}`).toString('base64');

const answering =
  (status: number): HttpFetch =>
  async () => ({ status, json: async () => ({}) });
const offline: HttpFetch = async () => {
  throw new Error(`connect ECONNREFUSED while sending Basic ${basic} and ${TOKEN}`);
};

/** Runs the command with Jira failing as `jira` says, Confluence reading its recording and the code as stubbed. */
async function run(
  jira: HttpFetch,
  env: Record<string, string> = environment,
  args: string[] = [],
  codeReadable = false,
) {
  const sources = createSourceRegistry();
  registerJiraSource(sources, { fetch: jira, environment: env });
  registerConfluenceSource(sources, {
    fetch: replayFetch(confluenceRecording),
    environment: env,
    pageSize: 2,
  });
  if (codeReadable) {
    sources.register('code', 'github', () => ({ facts: {} }));
  } else {
    registerCodeSource(sources, {
      fetch: answering(401),
      environment: env,
      git: async () => {
        throw new Error(`git failed with ${GITHUB_TOKEN}`);
      },
      loginToken: async () => undefined,
    });
  }
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources },
  );
  return { exitCode, printed, errors, output: [...printed, ...errors].join('\n') };
}

describe('agent-factory status when a system cannot be read', () => {
  it.each([
    [answering(401), 'no-credentials', 'Jira rejected the Atlassian email and API token.'],
    [answering(403), 'not-allowed', 'Jira does not let this account read the project "AF".'],
    [answering(404), 'not-found', 'Jira has no project "AF" on she-cluj.atlassian.net.'],
    [answering(429), 'limited', 'Jira limits the requests of this account at the moment.'],
    [offline, 'no-network', 'Jira could not be reached at she-cluj.atlassian.net.'],
  ])(
    'reports the Tracker with its reason, and still reads the Spec store (%#)',
    async (jira, failure, says) => {
      const { printed, output } = await run(jira, environment, [], true);

      expect(
        printed.filter((line) => line.startsWith('Note: the Tracker could not be read')),
      ).toHaveLength(1);
      expect(output).toContain(says);
      expect(output).not.toContain('Note: the Spec store could not be read');

      const json = await run(jira, environment, ['--json'], true);
      const snapshot = JSON.parse(json.printed.at(-1) ?? '') as {
        sources: { source: string; read: boolean; failure?: string }[];
      };
      expect(snapshot.sources.find(({ source }) => source === 'tracker')).toMatchObject({
        read: false,
        failure,
      });
      expect(snapshot.sources.find(({ source }) => source === 'spec-store')).toMatchObject({
        read: true,
      });
    },
  );

  it('reports every system that fails, each with its own reason, and the missing credentials by name', async () => {
    const { output } = await run(answering(403), {});

    expect(output).toContain('The Tracker could not be read: No Atlassian credential');
    expect(output).toContain('The Spec store could not be read: No Atlassian credential');
    expect(output).toContain('The code could not be read: No GitHub credential');
  });

  it.each([
    ['text', [] as string[]],
    ['JSON', ['--json']],
  ])('never prints a credential in the %s of a failing run', async (_format, args) => {
    for (const jira of [answering(401), answering(403), answering(404), offline]) {
      const { output } = await run(jira, environment, args);

      for (const secret of [TOKEN, GITHUB_TOKEN, basic, 'tok-', 'ghp-SECRET']) {
        expect(output).not.toContain(secret);
      }
    }
  });
});

describe('reading needs read access only', () => {
  it('asks Jira, Confluence and GitHub only with GET, and with POST only for the search of Jira', async () => {
    const asked: { method?: string; url: string }[] = [];
    const spy =
      (inner: HttpFetch): HttpFetch =>
      async (url, init) => {
        asked.push({ ...(init?.method === undefined ? {} : { method: init.method }), url });
        return inner(url, init);
      };
    const sources = createSourceRegistry();
    registerJiraSource(sources, { fetch: spy(answering(403)), environment });
    registerConfluenceSource(sources, {
      fetch: spy(replayFetch(confluenceRecording)),
      environment,
      pageSize: 2,
    });
    registerCodeSource(sources, {
      fetch: spy(answering(403)),
      environment,
      git: async () => '',
      loginToken: async () => undefined,
    });

    await runAsync(['status'], { print: () => {}, printError: () => {} }, { readFile, sources });

    expect(asked.length).toBeGreaterThan(0);
    for (const { method, url } of asked) {
      expect(['GET', 'POST']).toContain(method);
      if (method === 'POST') expect(url).toMatch(/\/rest\/api\/3\/search\/jql$/);
    }
  });
});

describe('the credentials file in .agent-factory', () => {
  function project(gitignore: string) {
    const folder = mkdtempSync(join(tmpdir(), 'af-credentials-'));
    execFileSync('git', ['init', '-q'], { cwd: folder });
    writeFileSync(join(folder, '.gitignore'), gitignore);
    mkdirSync(join(folder, '.agent-factory'));
    writeFileSync(
      join(folder, '.agent-factory', 'credentials'),
      `ATLASSIAN_EMAIL=ana@example.com\nATLASSIAN_API_TOKEN=${TOKEN}\n`,
    );
    return folder;
  }
  const load = (folder: string) =>
    environmentWithCredentialsFile(
      {},
      {
        readFile: (path) => {
          try {
            return readFileSync(join(folder, path), 'utf8');
          } catch {
            return undefined;
          }
        },
        isGitIgnored: isGitIgnoredIn(folder),
      },
    );

  it('is loaded from a project whose .gitignore ignores .agent-factory', () => {
    expect(load(project('.agent-factory/\n')).environment).toEqual({
      ATLASSIAN_EMAIL: 'ana@example.com',
      ATLASSIAN_API_TOKEN: TOKEN,
    });
  });

  it('is not loaded from a project that does not ignore it', () => {
    const { environment: loaded, notes } = load(project('node_modules/\n'));

    expect(loaded).toEqual({});
    expect(notes.join('\n')).not.toContain(TOKEN);
    expect(notes).toHaveLength(1);
  });

  it('is ignored by git in this repository', async () => {
    expect(
      isGitIgnoredIn(new URL('../..', import.meta.url).pathname)('.agent-factory/credentials'),
    ).toBe(true);
    expect(await gitIn('.')(['--version'])).toContain('git version');
  });
});
