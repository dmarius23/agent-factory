import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SpecStore } from '../conventions/index.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';
import { reviewSpecPullRequest } from './spec-pull-requests.js';
import type { SpecReview } from './spec-pull-requests.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-spec-pulls.json', import.meta.url), 'utf8')
    .replaceAll('{{merge:checkout}}', 'c1')
    .replaceAll('{{merge:payments}}', 'c2')
    .replaceAll('{{merge:form}}', 'c3'),
) as Recording;

const specStore: SpecStore = { kind: 'repository-files', folder: 'docs/specs' };

/** Sends a review as Bo and keeps the requests that were made, with their bodies. */
async function review(
  what: SpecReview,
  answer?: { status: number; body: unknown },
  token: string | null = 'tok-bo',
) {
  const requests: { method: string; path: string; body?: unknown; authorization?: string }[] = [];
  const replay = replayFetch(recording);
  const fetch: HttpFetch = async (url, init) => {
    requests.push({
      method: init?.method ?? 'GET',
      path: new URL(url).pathname,
      ...(init?.body === undefined ? {} : { body: JSON.parse(init.body) as unknown }),
      ...(init?.headers?.Authorization === undefined
        ? {}
        : { authorization: init.headers.Authorization }),
    });
    return answer !== undefined && init?.method === 'POST'
      ? { status: answer.status, json: async () => answer.body }
      : replay(url, init);
  };
  const result = await reviewSpecPullRequest(
    {
      fetch,
      environment: token === null ? {} : { GH_TOKEN: token },
      loginToken: async () => undefined,
    },
    specStore,
    'acme/shop',
    what,
  );
  return { result, writes: requests.filter(({ method }) => method !== 'GET') };
}

describe('Approve from the dashboard', () => {
  it('sends one approving review to the open pull request of the Spec, with the token of the person, and nothing else', async () => {
    const { result, writes } = await review({ feature: 'shipping', verdict: 'approve' });

    expect(writes).toEqual([
      {
        method: 'POST',
        path: '/repos/acme/shop/pulls/22/reviews',
        body: { event: 'APPROVE' },
        authorization: 'Bearer tok-bo',
      },
    ]);
    expect(result).toEqual({
      ok: true,
      link: 'https://github.com/acme/shop/pull/22#pullrequestreview-801',
    });
  });

  it('never merges: no request merges or closes the pull request', async () => {
    const { writes } = await review({ feature: 'shipping', verdict: 'approve' });

    expect(writes.map(({ path }) => path)).not.toContain('/repos/acme/shop/pulls/22/merge');
    expect(writes).toHaveLength(1);
  });

  it('sends nothing when no open pull request changes the Spec of the Feature', async () => {
    const { result, writes } = await review({ feature: 'payments', verdict: 'approve' });

    expect(writes).toEqual([]);
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('"payments"') });
  });

  it('sends nothing and names the credential when there is none', async () => {
    const { result, writes } = await review(
      { feature: 'shipping', verdict: 'approve' },
      undefined,
      null,
    );

    expect(writes).toEqual([]);
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('GH_TOKEN') });
  });

  it.each([
    [
      422,
      'Can not approve your own pull request',
      'GitHub said: Can not approve your own pull request.',
    ],
    [
      403,
      'Resource not accessible by personal access token',
      'GitHub said: Resource not accessible by personal access token.',
    ],
  ])(
    'gives the reason of GitHub when it answers %i, and says that nothing was changed',
    async (status, message, words) => {
      const { result } = await review(
        { feature: 'shipping', verdict: 'approve' },
        { status, body: { message } },
      );

      expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(words) });
      expect(result).toMatchObject({ reason: expect.stringContaining('nothing was changed') });
    },
  );

  it('says what to do when GitHub rejects the token', async () => {
    const { result } = await review(
      { feature: 'shipping', verdict: 'approve' },
      { status: 401, body: {} },
    );

    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('gh auth login') });
  });
});

describe('Request changes from the dashboard', () => {
  it('sends one review that requests changes, with the comment', async () => {
    const { result, writes } = await review({
      feature: 'shipping',
      verdict: 'request-changes',
      comment: 'Please say who pays for returns.',
    });

    expect(writes).toEqual([
      {
        method: 'POST',
        path: '/repos/acme/shop/pulls/22/reviews',
        body: { event: 'REQUEST_CHANGES', body: 'Please say who pays for returns.' },
        authorization: 'Bearer tok-bo',
      },
    ]);
    expect(result).toEqual({
      ok: true,
      link: 'https://github.com/acme/shop/pull/22#pullrequestreview-802',
    });
  });

  it('sends nothing without a comment, because GitHub needs one and the author needs to know what to fix', async () => {
    const { result, writes } = await review({
      feature: 'shipping',
      verdict: 'request-changes',
      comment: '  ',
    });

    expect(writes).toEqual([]);
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('needs a comment') });
  });
});
