import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerConfluenceSource, replayFetch } from '../../stores/index.js';
import type { Recording } from '../../stores/index.js';
import { configurationOf } from '../../cli/read-project.js';
import { createSourceRegistry } from '../../cli/source-registry.js';
import { projectReader } from '../operations/project-reader.js';
import { createReading } from '../operations/reading.js';
import { signInReader } from '../operations/sign-ins.js';
import { createApp } from './app.js';

const recording = JSON.parse(
  readFileSync(
    new URL('../../stores/recordings/confluence-agentfacto-specs.json', import.meta.url),
    'utf8',
  ),
) as Recording;

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const HOST = 'localhost:4777';
const allowed = { Authorization: 'Bearer secret-1' };

/** The local program on the recording of Confluence that `stores` keeps: the Specs of this project. */
function dashboard() {
  const sources = createSourceRegistry();
  registerConfluenceSource(sources, {
    fetch: replayFetch(recording),
    environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
    pageSize: 2,
  });
  sources.register('tracker', 'jira', () => ({ facts: {} }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const reading = createReading({
    read: projectReader({ sample: false, environment: { readFile, sources } }),
    version: '1.2.3',
    now: () => new Date('2026-12-01T10:00:00Z'),
  });
  return createApp({
    secret: 'secret-1',
    hosts: [HOST],
    reading,
    version: '1.2.3',
    signIns: signInReader({
      configuration: () => configurationOf({ readFile }),
      environment: {},
      fetch: () => Promise.resolve({ status: 401, json: () => Promise.resolve({}) }),
      loginToken: () => Promise.resolve(undefined),
    }),
    pageDirectory: new URL('./fixtures/page/', import.meta.url).pathname,
  });
}

const get = (path: string, headers: Record<string, string> = allowed) =>
  dashboard().request(`http://${HOST}${path}`, { headers });

describe('the Spec of a Feature operation', () => {
  it('gives the Spec of conventions ready to show, with its version and its link', async () => {
    const response = await get('/api/spec/conventions');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      feature: 'conventions',
      version: '7',
      link: expect.stringContaining('/spaces/AgentFacto/pages/693075972/AF-20+Conventions'),
      html: expect.stringContaining('<h2>User stories</h2>'),
    });
  });

  it('gives the User stories of conventions as a list', async () => {
    const body = await (await get('/api/spec/conventions')).json();
    expect(body.html).toContain('S1: As a developer, I want IDs and lines read.');
  });

  it('keeps the Mermaid block of stores as code marked mermaid', async () => {
    const body = await (await get('/api/spec/stores')).json();
    expect(body.html).toContain('<code class="language-mermaid">flowchart LR');
  });

  it('says that a Feature has no Spec', async () => {
    const response = await get('/api/spec/payments');
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ ok: false });
  });

  it('is refused without the secret', async () => {
    expect((await get('/api/spec/conventions', {})).status).toBe(401);
  });
});
