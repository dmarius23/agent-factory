import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerJiraSource, replayFetch } from '../../stores/index.js';
import type { Recording } from '../../stores/index.js';
import { createSourceRegistry } from '../../cli/source-registry.js';
import { projectReader } from '../operations/project-reader.js';
import { snapshotOperation } from '../operations/snapshot.js';
import { createApp } from './app.js';

const recording = JSON.parse(
  readFileSync(new URL('../../stores/recordings/jira-af-search.json', import.meta.url), 'utf8'),
) as Recording;

/** The Project configuration of this repository: Jira, Confluence and GitHub. */
const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const SECRET = 'secret-1';
const HOST = 'localhost:4777';

/** The local program on the recordings of this project, as the page would meet it. */
function dashboard(options: { sample?: boolean; readFile?: typeof readFile } = {}) {
  const sources = createSourceRegistry();
  registerJiraSource(sources, {
    fetch: replayFetch(recording),
    environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
    pageSize: 5,
  });
  sources.register('spec-store', 'confluence', () => ({ facts: {} }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const read = projectReader({
    sample: options.sample ?? false,
    environment: { readFile: options.readFile ?? readFile, sources },
  });
  return createApp({
    secret: SECRET,
    hosts: [HOST],
    snapshot: () => snapshotOperation({ read, version: '1.2.3', now: new Date('2026-12-01') }),
    pageDirectory: new URL('./fixtures/page/', import.meta.url).pathname,
  });
}

const allowed = { Authorization: `Bearer ${SECRET}` };
const get = (
  app: ReturnType<typeof dashboard>,
  path: string,
  headers: Record<string, string> = {},
) => app.request(`http://${HOST}${path}`, { headers });

describe('the Snapshot operation', () => {
  it('gives the Features of this project, read from the recordings, with the version of the tool', async () => {
    const response = await get(dashboard(), '/api/snapshot', allowed);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.version).toBe('1.2.3');
    expect(
      body.snapshot.features.map((f: { name: string; status: string }) => [f.name, f.status]),
    ).toEqual([
      ['conventions', 'spec-in-progress'],
      ['core', 'spec-in-progress'],
      ['stores', 'needs-info'],
    ]);
  });

  it('gives the sample project without any sign-in', async () => {
    const response = await get(dashboard({ sample: true }), '/api/snapshot', allowed);

    const body = await response.json();
    expect(body.snapshot.features.map((f: { name: string }) => f.name)).toContain('customers');
  });

  it('says what is missing when the project has no Project configuration', async () => {
    const response = await get(dashboard({ readFile: () => undefined }), '/api/snapshot', allowed);

    expect(response.status).toBe(503);
    expect((await response.json()).lines[0]).toBe(
      'There is no Project configuration here: docs/agents/issue-tracker.md, docs/agents/triage-labels.md and docs/agents/agent-factory.md are missing.',
    );
  });
});

describe('who may use the local program', () => {
  it.each([
    ['without the secret', {}],
    ['with another secret', { Authorization: 'Bearer other' }],
    ['with the secret in another form', { Authorization: SECRET }],
  ])('refuses a request %s', async (_name, headers) => {
    const response = await get(dashboard(), '/api/snapshot', headers);

    expect(response.status).toBe(401);
  });

  it.each([
    ['an Origin of another website', { Origin: 'https://evil.example' }],
    ['a browser that says the request is cross-site', { 'Sec-Fetch-Site': 'cross-site' }],
    [
      'a browser that says the request is same-site, not same-origin',
      { 'Sec-Fetch-Site': 'same-site' },
    ],
  ])('refuses a request that has the secret and comes with %s', async (_name, headers) => {
    const response = await get(dashboard(), '/api/snapshot', { ...allowed, ...headers });

    expect(response.status).toBe(403);
  });

  it('accepts a request from the page of the program itself', async () => {
    const response = await get(dashboard(), '/api/snapshot', {
      ...allowed,
      Origin: `http://${HOST}`,
      'Sec-Fetch-Site': 'same-origin',
    });

    expect(response.status).toBe(200);
  });

  it('refuses a request addressed to another host name, as a rebinding attack makes', async () => {
    const response = await dashboard().request('http://evil.example:4777/api/snapshot', {
      headers: allowed,
    });

    expect(response.status).toBe(403);
  });
});

describe('the page', () => {
  it('is served from the package at the root address', async () => {
    const response = await get(dashboard(), '/?secret=secret-1');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('<div id="root">');
  });

  it('is served with a policy that lets it load nothing from outside', async () => {
    const response = await get(dashboard(), '/');

    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
  });

  it('serves its files with their types', async () => {
    const response = await get(dashboard(), '/assets/page.js');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/javascript');
  });

  it.each(['/assets/missing.js', '/../app.ts', '/%2e%2e/app.ts', '/assets/../../app.ts'])(
    'does not serve %s',
    async (path) => {
      const response = await get(dashboard(), path);

      expect(response.status).toBe(404);
    },
  );

  it('refuses a request for it from another host name', async () => {
    const response = await dashboard().request('http://evil.example:4777/', {});

    expect(response.status).toBe(403);
  });
});
