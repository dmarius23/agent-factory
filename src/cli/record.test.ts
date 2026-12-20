import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerConfluenceSource, registerJiraSource, replayFetch } from '../stores/index.js';
import type { HttpFetch, Recording } from '../stores/index.js';
import { runRecord } from './record.js';
import { createSourceRegistry } from './source-registry.js';

const recordingOf = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../stores/recordings/${name}.json`, import.meta.url), 'utf8'),
  ) as Recording;

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const TOKEN = 'ATATTplanted-secret-token-1234';
const CREDENTIALS = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: TOKEN };

/** A fake network: the answers of Jira and Confluence are recordings with a token and an email planted in them. */
function fakeNetwork(options: { githubFails?: boolean } = {}) {
  const jira = replayFetch({
    ...recordingOf('jira-af-search'),
    exchanges: [
      ...recordingOf('jira-af-search').exchanges,
      ...recordingOf('jira-af-epic-history').exchanges,
    ],
  });
  const confluence = replayFetch(recordingOf('confluence-agentfacto-specs'));
  const authorizations: string[] = [];
  const network: HttpFetch = async (url, init) => {
    authorizations.push(init?.headers?.['Authorization'] ?? '');
    if (url.startsWith('https://api.github.com')) {
      if (options.githubFails) throw new Error(`connect failed with ${TOKEN}`);
      return {
        status: 200,
        json: async () => ({ items: [], avatar_url: 'https://avatars.example.com/u/1' }),
      };
    }
    const answer = await (new URL(url).pathname.startsWith('/wiki') ? confluence : jira)(url, init);
    const body = (await answer.json()) as Record<string, unknown>;
    return {
      status: answer.status,
      json: async () => ({
        ...body,
        planted: `${TOKEN} owner ana.pop@example.com account 712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71`,
        avatarUrls: { '48x48': 'https://secure.gravatar.com/avatar/abc' },
      }),
    };
  };
  return { network, authorizations };
}

async function record(args: string[], options: { githubFails?: boolean } = {}) {
  const { network, authorizations } = fakeNetwork(options);
  const files = new Map<string, string>();
  const folders: string[] = [];
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runRecord(
    ['record', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    {
      readFile,
      fetch: network,
      secrets: [TOKEN],
      now: new Date('2026-12-20T10:00:00Z'),
      writeFile: (path, text) => void files.set(path, text),
      makeDirectory: (path) => void folders.push(path),
      buildSources: (fetch) => {
        const sources = createSourceRegistry();
        registerJiraSource(sources, { fetch, environment: CREDENTIALS, pageSize: 5 });
        registerConfluenceSource(sources, { fetch, environment: CREDENTIALS, pageSize: 2 });
        sources.registerAsync('code', 'github', async () => {
          const answer = await fetch('https://api.github.com/repos/dmarius23/agent-factory/pulls', {
            headers: { Authorization: `Bearer ${TOKEN}` },
          });
          await answer.json();
          return { facts: {} };
        });
        return sources;
      },
    },
  );
  return { exitCode, files, folders, printed, errors, authorizations };
}

const parsed = (files: Map<string, string>, path: string) =>
  JSON.parse(files.get(path) ?? 'null') as Recording;

describe('agent-factory record', () => {
  it('writes one file per store into the default folder', async () => {
    const { exitCode, files, folders } = await record([]);

    expect(exitCode).toBe(0);
    expect([...files.keys()].sort()).toEqual([
      '.agent-factory/recordings/confluence.json',
      '.agent-factory/recordings/github.json',
      '.agent-factory/recordings/jira.json',
    ]);
    expect(folders).toEqual(['.agent-factory/recordings']);
  });

  it('writes into the folder of --out', async () => {
    const { files } = await record(['--out=my/recordings/']);

    expect([...files.keys()].sort()).toEqual([
      'my/recordings/confluence.json',
      'my/recordings/github.json',
      'my/recordings/jira.json',
    ]);
  });

  it.each([
    ['jira', 'POST', '/rest/api/3/search/jql'],
    ['confluence', 'GET', '/wiki/api/v2/pages/692322305/children?limit=2'],
    ['github', 'GET', '/repos/dmarius23/agent-factory/pulls'],
  ])('keeps in %s.json only the exchanges of that store', async (store, method, path) => {
    const { files } = await record([]);

    const { exchanges } = parsed(files, `.agent-factory/recordings/${store}.json`);
    expect(exchanges[0]?.request).toMatchObject({ method, path });
    expect(
      exchanges.every(
        ({ request }) => request.path.startsWith('/wiki') === (store === 'confluence'),
      ),
    ).toBe(true);
  });

  it('gives each file the header of a recording that was not written by hand', async () => {
    const { files } = await record([]);

    const header = parsed(files, '.agent-factory/recordings/jira.json')._recording;
    expect(header).toMatchObject({ handWritten: false, recordedOn: '2026-12-20' });
    expect(header.source).toContain('Jira');
    expect(header.howToRecord).toContain('agent-factory record');
  });

  it('cleans emails, account IDs and avatars out of the files', async () => {
    const { files } = await record([]);

    const text = files.get('.agent-factory/recordings/jira.json') ?? '';
    expect(text).toMatch(/\[token\] owner user-\d+@example\.com account account-\d+/);
    expect(text).not.toContain('ana.pop@example.com');
    expect(text).not.toContain('712020:');
    expect(text).not.toContain('avatarUrls');
    expect(text).not.toContain('gravatar');
    expect(files.get('.agent-factory/recordings/github.json')).not.toContain('avatar_url');
  });

  it('keeps no secret in a file, in the output or in an error, though the requests carried it', async () => {
    const { files, printed, errors, authorizations } = await record([], { githubFails: true });

    expect(authorizations.some((value) => value.length > 0)).toBe(true);
    const everything = [...files.values(), ...printed, ...errors].join('\n');
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toContain('Authorization');
    expect(everything).not.toContain('ana@example.com');
    expect(everything).not.toContain('Basic ');
  });

  it('lists the files it wrote and tells the person to review them before committing', async () => {
    const { printed } = await record([]);

    expect(printed).toEqual([
      'Wrote .agent-factory/recordings/jira.json',
      'Wrote .agent-factory/recordings/confluence.json',
      'Wrote .agent-factory/recordings/github.json',
      'Review every file before you commit it: the cleaning removes emails, account IDs, tokens and avatars, but only you can tell that nothing private is left.',
      'The folder is git-ignored. Copy the files you keep to src/stores/recordings, then commit them.',
    ]);
  });

  it('reports a store that could not be read and still writes the other files', async () => {
    const { exitCode, files, printed, errors } = await record([], { githubFails: true });

    expect(exitCode).toBe(1);
    expect([...files.keys()].sort()).toEqual([
      '.agent-factory/recordings/confluence.json',
      '.agent-factory/recordings/jira.json',
    ]);
    expect(errors).toContain(
      'GitHub could not be read: connect failed with [token]. No file was written for it.',
    );
    expect(printed).toContain('Wrote .agent-factory/recordings/jira.json');
  });

  it.each([
    [['--nope'], '"--nope" is not an option of record.'],
    [['one', 'two'], 'record takes no name.'],
  ])('refuses %j', async (args, message) => {
    const { exitCode, files, errors } = await record(args);

    expect(exitCode).toBe(2);
    expect(errors[0]).toBe(message);
    expect(files.size).toBe(0);
  });
});
