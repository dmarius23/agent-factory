import { describe, expect, it } from 'vitest';
import { snapshotClient } from './client.js';

describe('the Snapshot operation as the page calls it', () => {
  it('sends the secret of the address with the request', async () => {
    const seen: [string, RequestInit | undefined][] = [];
    const client = snapshotClient({ search: '?secret=abc' }, (url, init) => {
      seen.push([String(url), init]);
      return Promise.resolve(Response.json({ ok: true, version: '1' }));
    });

    await client();

    expect(seen).toEqual([['/api/snapshot', { headers: { Authorization: 'Bearer abc' } }]]);
  });

  it('says how to fix a refused secret', async () => {
    const client = snapshotClient({ search: '' }, () =>
      Promise.resolve(Response.json({}, { status: 401 })),
    );

    await expect(client()).rejects.toThrow(
      'The secret is missing or wrong. Open the address that the command printed.',
    );
  });
});
