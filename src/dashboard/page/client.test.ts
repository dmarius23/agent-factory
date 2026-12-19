import { describe, expect, it } from 'vitest';
import { pageApi } from './client.js';

/** Records each request the page makes and answers with `answer`. */
function recorded(answer: () => Response = () => Response.json({ ok: true })) {
  const seen: [string, RequestInit | undefined][] = [];
  const api = pageApi(
    { pathname: '/', search: '?secret=abc', hash: '' },
    (url, init) => {
      seen.push([String(url), init]);
      return Promise.resolve(answer());
    },
    { replaceState: () => undefined },
  );
  return { api, seen };
}

const BEARER = { Authorization: 'Bearer abc' };

describe('the operations as the page calls them', () => {
  it('asks for the snapshot with the secret of the address', async () => {
    const { api, seen } = recorded();

    await api.snapshot();

    expect(seen).toEqual([['/api/snapshot', { headers: BEARER }]]);
  });

  it('sends the mark of the snapshot it has', async () => {
    const { api, seen } = recorded();

    await api.snapshot('m 1');

    expect(seen).toEqual([['/api/snapshot?since=m%201', { headers: BEARER }]]);
  });

  it('asks the local program to refresh now with a POST', async () => {
    const { api, seen } = recorded();

    await api.refresh();

    expect(seen).toEqual([['/api/refresh', { method: 'POST', headers: BEARER }]]);
  });

  it('asks for the session', async () => {
    const { api, seen } = recorded();

    await api.session();

    expect(seen).toEqual([['/api/session', { headers: BEARER }]]);
  });

  it('tells whether the tab is shown', async () => {
    const { api, seen } = recorded(() => new Response(null, { status: 204 }));

    await api.visibility(false);

    expect(seen).toEqual([
      [
        '/api/visibility',
        {
          method: 'POST',
          headers: { ...BEARER, 'Content-Type': 'application/json' },
          body: '{"visible":false}',
        },
      ],
    ]);
  });

  it.each([
    ['/', '?secret=abc', '#/board', '/#/board'],
    ['/', '?secret=abc', '', '/'],
    ['/', '?secret=abc&x=1', '#/feature/payments', '/?x=1#/feature/payments'],
  ])(
    'takes the secret out of the address %s%s%s, so a copied link never carries it',
    async (pathname, search, hash, replaced) => {
      const replacements: unknown[][] = [];
      const seen: (HeadersInit | undefined)[] = [];
      const api = pageApi(
        { pathname, search, hash },
        (_url, init) => {
          seen.push(init?.headers);
          return Promise.resolve(Response.json({ ok: true }));
        },
        { replaceState: (...args: unknown[]) => void replacements.push(args) },
      );

      await api.snapshot();

      expect(replacements).toEqual([[null, '', replaced]]);
      expect(seen).toEqual([BEARER]);
    },
  );

  it('leaves the address alone when it carries no secret', () => {
    const replacements: unknown[][] = [];

    pageApi(
      { pathname: '/', search: '', hash: '#/board' },
      () => Promise.resolve(Response.json({})),
      { replaceState: (...args: unknown[]) => void replacements.push(args) },
    );

    expect(replacements).toEqual([]);
  });

  it('says how to fix a refused secret', async () => {
    const api = pageApi({ pathname: '/', search: '', hash: '' }, () =>
      Promise.resolve(Response.json({}, { status: 401 })),
    );

    await expect(api.snapshot()).rejects.toThrow(
      'The secret is missing or wrong. Open the address that the command printed.',
    );
  });

  it('still reads the lines of an answer that says the project cannot be read', async () => {
    const api = pageApi({ pathname: '/', search: '', hash: '' }, () =>
      Promise.resolve(Response.json({ ok: false, lines: ['x'] }, { status: 503 })),
    );

    expect(await api.snapshot()).toMatchObject({ ok: false, lines: ['x'] });
  });
});
