import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerJiraSource, replayFetch } from '../../stores/index.js';
import type { HttpFetch, Recording } from '../../stores/index.js';
import { configurationOf } from '../../cli/read-project.js';
import { createSourceRegistry } from '../../cli/source-registry.js';
import { projectReader } from '../operations/project-reader.js';
import { createReading } from '../operations/reading.js';
import { signInReader } from '../operations/sign-ins.js';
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
const ENVIRONMENT = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-secret-1' };
/** Atlassian says who the token belongs to; GitHub is not asked for in this test. */
const signInFetch: HttpFetch = (url) =>
  Promise.resolve({
    status: url.endsWith('/myself') ? 200 : 401,
    json: () => Promise.resolve({ emailAddress: 'ana@example.com' }),
  });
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
  const reading = createReading({
    read,
    version: '1.2.3',
    now: () => new Date('2026-12-01T10:00:00Z'),
    sample: options.sample ?? false,
  });
  return createApp({
    secret: SECRET,
    hosts: [HOST],
    reading,
    version: '1.2.3',
    signIns: signInReader({
      configuration: () => configurationOf({ readFile: options.readFile ?? readFile }),
      environment: ENVIRONMENT,
      fetch: signInFetch,
      loginToken: () => Promise.resolve(undefined),
    }),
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
    const body = await response.json();
    expect(body.notSetUp).toEqual({ skill: '/setup-agent-factory' });
    expect(body.lines[0]).toBe(
      'There is no Project configuration here: docs/agents/issue-tracker.md, docs/agents/triage-labels.md and docs/agents/agent-factory.md are missing.',
    );
  });
});

const post = (app: ReturnType<typeof dashboard>, path: string, body?: unknown) =>
  app.request(`http://${HOST}${path}`, {
    method: 'POST',
    headers: { ...allowed, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('the Snapshot operation when the page has the snapshot', () => {
  it('says that nothing changed, with the readings of the sources, when the page sends its mark', async () => {
    const app = dashboard();
    const first = await (await get(app, '/api/snapshot', allowed)).json();

    const response = await get(app, `/api/snapshot?since=${first.mark}`, allowed);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ unchanged: true, mark: first.mark });
    expect(body.sources.map((source: { source: string }) => source.source)).toEqual([
      'tracker',
      'spec-store',
      'approvals',
      'code',
    ]);
    expect(body).not.toHaveProperty('snapshot');
  });

  it('gives the snapshot again when the mark is not the current one', async () => {
    const response = await get(dashboard(), '/api/snapshot?since=old', allowed);

    expect((await response.json()).snapshot.features).toHaveLength(3);
  });
});

describe('the Refresh now operation', () => {
  it('reads the sources again and gives the snapshot', async () => {
    const response = await post(dashboard(), '/api/refresh');

    expect(response.status).toBe(200);
    expect((await response.json()).snapshot.features).toHaveLength(3);
  });

  it('is refused without the secret', async () => {
    const response = await dashboard().request(`http://${HOST}/api/refresh`, { method: 'POST' });

    expect(response.status).toBe(401);
  });
});

describe('the Session operation', () => {
  it('gives who the person is signed in as, the state and last reading of each source, and the version', async () => {
    const app = dashboard();
    // The page asks for the snapshot first; the Session operation does not wait for it.
    await get(app, '/api/snapshot', allowed);
    const response = await get(app, '/api/session', allowed);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.version).toBe('1.2.3');
    expect(body.signedInAs).toEqual([
      { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' },
      { system: 'GitHub', state: 'not-signed-in', fix: expect.stringContaining('gh auth login') },
    ]);
    expect(body.sources.map((s: { source: string; state: string }) => [s.source, s.state])).toEqual(
      [
        ['tracker', 'read'],
        ['spec-store', 'read'],
        ['approvals', 'read'],
        ['code', 'read'],
      ],
    );
    expect(body.refreshIntervalSeconds).toBe(20);
    expect(body.load).toEqual({ state: 'read' });
  });

  it('answers while the first load is going on, without waiting for it', async () => {
    const body = await (await get(dashboard(), '/api/session', allowed)).json();

    expect(body.load).toEqual({ state: 'reading', stores: [] });
    expect(body.sources).toEqual([]);
  });

  it('never sends a sign-in to the page', async () => {
    const response = await get(dashboard(), '/api/session', allowed);

    const text = await response.text();
    expect(text).not.toContain('tok-secret-1');
    expect(text).not.toContain('Authorization');
  });
});

describe('the pause while the tab is hidden', () => {
  it.each([false, true])('is told by the page when it is shown: %s', async (visible) => {
    const app = dashboard();

    const response = await post(app, '/api/visibility', { visible });

    expect(response.status).toBe(204);
    expect((await (await get(app, '/api/session', allowed)).json()).visible).toBe(visible);
  });

  it('refuses a body that does not say whether the tab is shown', async () => {
    const response = await post(dashboard(), '/api/visibility', { visible: 'yes' });

    expect(response.status).toBe(400);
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
