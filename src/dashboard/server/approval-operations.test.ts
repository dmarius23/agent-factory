import { describe, expect, it } from 'vitest';
import type { HttpAnswer, HttpFetch } from '../../stores/index.js';
import type { Reading } from '../operations/reading.js';
import { approvalAnswer } from '../page/fixed-snapshots.js';
import { createApp } from './app.js';

const SECRET = 'secret-1';
const HOST = 'localhost:4777';
const allowed = { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };

const answer = (status: number, body: unknown = {}): HttpAnswer => ({
  status,
  json: () => Promise.resolve(body),
});

/** The local program on an invented project, with a fake Jira that records every request. */
function dashboard(writes: HttpAnswer[] = []) {
  const sent: { method: string; url: string; body: unknown }[] = [];
  const queue = [...writes];
  const fetch: HttpFetch = (url, init) => {
    const method = init?.method ?? 'GET';
    sent.push({ method, url, body: init?.body === undefined ? undefined : JSON.parse(init.body) });
    if (method === 'GET') {
      return Promise.resolve(
        answer(200, {
          transitions: [
            { id: '11', to: { name: 'Spec in progress' } },
            { id: '21', to: { name: 'Breakdown awaiting approval' } },
          ],
        }),
      );
    }
    return Promise.resolve(queue.shift() ?? answer(204));
  };
  const app = createApp({
    secret: SECRET,
    hosts: [HOST],
    reading: { snapshot: () => Promise.resolve(approvalAnswer()) } as unknown as Reading,
    version: '1.2.3',
    signIns: () =>
      Promise.resolve([{ system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' }]),
    pageDirectory: new URL('./fixtures/page/', import.meta.url).pathname,
    access: {
      fetch,
      environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
      loginToken: () => Promise.resolve(undefined),
    },
  });
  const post = (path: string, body: unknown, headers: Record<string, string> = allowed) =>
    app.request(`http://${HOST}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { post, sent };
}

describe('the Approve and Request changes operations over HTTP', () => {
  it('sends the approval to the store and answers where it was recorded and under which name', async () => {
    const { post, sent } = dashboard();
    const response = await post('/api/approve', { feature: 'payments', subject: 'spec' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      verdict: 'approve',
      as: 'ana@example.com',
      recordedIn: expect.stringContaining('Jira at example.atlassian.net'),
    });
    expect(sent.map(({ method }) => method)).toEqual(['GET', 'POST']);
  });

  it('sends the request for changes with its comment', async () => {
    const { post, sent } = dashboard();
    const response = await post('/api/request-changes', {
      feature: 'payments',
      comment: 'Define refunds.',
    });
    expect(response.status).toBe(200);
    expect(JSON.stringify(sent.at(-1)?.body)).toContain('Define refunds.');
  });

  it('answers the reason of the store when it refuses, with status 409', async () => {
    const { post } = dashboard([answer(400, { errorMessages: ['Needs a reviewer.'] })]);
    const response = await post('/api/approve', { feature: 'payments', subject: 'spec' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      ok: false,
      status: 409,
      reason: 'Jira refused: Needs a reviewer.',
    });
  });

  it.each([
    ['/api/approve', { feature: 'payments', subject: 'plan' }],
    ['/api/approve', { subject: 'spec' }],
    ['/api/request-changes', { feature: 'payments' }],
    ['/api/request-changes', 'text'],
  ])('refuses a malformed request to %s: %j', async (path, body) => {
    const { post, sent } = dashboard();
    const response = await post(path, body);
    expect(response.status).toBe(400);
    expect(sent).toEqual([]);
  });

  it.each(['/api/approve', '/api/request-changes'])(
    'refuses %s without the secret, and sends nothing to a store',
    async (path) => {
      const { post, sent } = dashboard();
      const response = await post(
        path,
        { feature: 'payments', subject: 'spec', comment: 'x' },
        { 'Content-Type': 'application/json' },
      );
      expect(response.status).toBe(401);
      expect(sent).toEqual([]);
    },
  );

  it('refuses a request that comes from another website, and sends nothing to a store', async () => {
    const { post, sent } = dashboard();
    const response = await post(
      '/api/approve',
      { feature: 'payments', subject: 'spec' },
      { ...allowed, Origin: 'https://evil.example' },
    );
    expect(response.status).toBe(403);
    expect(sent).toEqual([]);
  });

  it('records nothing when the local program has no access to the stores', async () => {
    const app = createApp({
      secret: SECRET,
      hosts: [HOST],
      reading: { snapshot: () => Promise.resolve(approvalAnswer()) } as unknown as Reading,
      version: '1.2.3',
      signIns: () => Promise.resolve([]),
      pageDirectory: '/nonexistent',
    });
    const response = await app.request(`http://${HOST}/api/approve`, {
      method: 'POST',
      headers: allowed,
      body: JSON.stringify({ feature: 'payments', subject: 'spec' }),
    });
    expect(response.status).toBe(503);
  });
});
