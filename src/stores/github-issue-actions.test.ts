import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { approveOnGitHubIssue, replayFetch, requestChangesOnGitHubIssue } from './index.js';
import type { HttpAnswer, HttpFetch, Recording } from './index.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-issues.json', import.meta.url), 'utf8'),
) as Recording;

interface Sent {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

const answer = (status: number, body: unknown = {}): HttpAnswer => ({
  status,
  json: () => Promise.resolve(body),
});

/** A fake GitHub: lists the issues from the recording, and gives the answers in order for the writes. */
function fakeGitHub(writes: (HttpAnswer | Error)[] = []): { fetch: HttpFetch; sent: Sent[] } {
  const replay = replayFetch(recording);
  const sent: Sent[] = [];
  const queue = [...writes];
  const fetch: HttpFetch = (url, init) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return replay(url, init);
    sent.push({
      method,
      url,
      authorization: init?.headers?.Authorization,
      body: init?.body === undefined ? undefined : JSON.parse(init.body),
    });
    const next = queue.shift() ?? answer(200);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { fetch, sent };
}

const options = (fetch: HttpFetch, token?: string) => ({
  fetch,
  environment: {},
  loginToken: async () => token ?? 'gho-ana',
});
const base = 'https://api.github.com/repos/acme/shop/issues';
const LINK = 'https://github.com/acme/shop/issues/22';
const LABELS_OF_22 = [{ name: 'feature' }, { name: 'spec-submitted' }];

describe('approveOnGitHubIssue', () => {
  it.each([
    { approve: 'spec', label: 'spec-approved' },
    { approve: 'breakdown', label: 'breakdown-approved' },
  ] as const)(
    'adds the label $label to the issue of the Feature, with the credentials of the person',
    async ({ approve, label }) => {
      const { fetch, sent } = fakeGitHub([answer(200, LABELS_OF_22)]);

      const result = await approveOnGitHubIssue(options(fetch), 'acme/shop', {
        feature: 'stores',
        approve,
      });

      expect(result).toEqual({ ok: true, link: LINK });
      expect(sent).toEqual([
        {
          method: 'POST',
          url: `${base}/22/labels`,
          authorization: 'Bearer gho-ana',
          body: { labels: [label] },
        },
      ]);
    },
  );

  it('says that the Feature has no issue, and writes nothing', async () => {
    const { fetch, sent } = fakeGitHub();

    const result = await approveOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'shipping',
      approve: 'spec',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('No issue labelled "feature" opens with "Feature: shipping"'),
    });
    expect(sent).toEqual([]);
  });

  it('says what to set when there is no GitHub credential, and writes nothing', async () => {
    const { fetch, sent } = fakeGitHub();

    const result = await approveOnGitHubIssue(
      { fetch, environment: {}, loginToken: async () => undefined },
      'acme/shop',
      { feature: 'stores', approve: 'spec' },
    );

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('Run "gh auth login", or set GH_TOKEN'),
    });
    expect(sent).toEqual([]);
  });

  it.each([
    {
      status: 403,
      says: 'GitHub said: Resource not accessible by personal access token. Nothing was changed.',
    },
    { status: 404, says: 'GitHub said: Not Found. Nothing was changed.' },
    { status: 422, says: 'GitHub said: Validation Failed. Nothing was changed.' },
  ])('gives the reason of GitHub when it answers $status', async ({ status, says }) => {
    const messages: Record<number, string> = {
      403: 'Resource not accessible by personal access token',
      404: 'Not Found',
      422: 'Validation Failed',
    };
    const { fetch } = fakeGitHub([answer(status, { message: messages[status] })]);

    const result = await approveOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      approve: 'spec',
    });

    expect(result).toEqual({ ok: false, reason: expect.stringContaining(says) });
  });

  it('says that the token was rejected, and that nothing was changed, when GitHub answers 401', async () => {
    const { fetch } = fakeGitHub([answer(401, { message: 'Bad credentials' })]);

    const result = await approveOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      approve: 'spec',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringMatching(
        /^GitHub rejected the token\. .*"gh auth login".* Nothing was changed\.$/,
      ),
    });
  });

  it('says that GitHub could not be reached when the request fails, without its error', async () => {
    const { fetch } = fakeGitHub([new Error('getaddrinfo ENOTFOUND api.github.com')]);

    const result = await approveOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      approve: 'spec',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('GitHub could not be reached'),
    });
    expect(JSON.stringify(result)).not.toContain('ENOTFOUND');
  });
});

describe('requestChangesOnGitHubIssue', () => {
  it('removes the submitted label from the issue and puts the comment on it', async () => {
    const { fetch, sent } = fakeGitHub([answer(200, []), answer(201, { html_url: `${LINK}#c1` })]);

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: 'Say which scopes the token needs.',
    });

    expect(result).toEqual({ ok: true, link: `${LINK}#c1` });
    expect(sent).toEqual([
      {
        method: 'DELETE',
        url: `${base}/22/labels/spec-submitted`,
        authorization: 'Bearer gho-ana',
        body: undefined,
      },
      {
        method: 'POST',
        url: `${base}/22/comments`,
        authorization: 'Bearer gho-ana',
        body: { body: 'Say which scopes the token needs.' },
      },
    ]);
  });

  it('asks for a comment, and writes nothing, when the comment is empty', async () => {
    const { fetch, sent } = fakeGitHub();

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: '  \n ',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('Write a comment that says what to change'),
    });
    expect(sent).toEqual([]);
  });

  it('gives the reason of GitHub, and removes nothing, when GitHub refuses to take the label off', async () => {
    const { fetch, sent } = fakeGitHub([answer(403, { message: 'Must have push access' })]);

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: 'Say which scopes.',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('GitHub said: Must have push access. Nothing was changed.'),
    });
    expect(sent.map(({ method }) => method)).toEqual(['DELETE']);
  });

  it('puts the submitted label back, and says so, when GitHub refuses the comment', async () => {
    const { fetch, sent } = fakeGitHub([
      answer(200, []),
      answer(403, { message: 'Issue is locked' }),
      answer(200, LABELS_OF_22),
    ]);

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: 'Say which scopes.',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('GitHub said: Issue is locked. Nothing was changed.'),
    });
    expect(sent.map(({ method, url, body }) => [method, url.slice(base.length), body])).toEqual([
      ['DELETE', '/22/labels/spec-submitted', undefined],
      ['POST', '/22/comments', { body: 'Say which scopes.' }],
      ['POST', '/22/labels', { labels: ['spec-submitted'] }],
    ]);
  });

  it('says that the label could not be put back, and where, when GitHub refuses that too', async () => {
    const { fetch } = fakeGitHub([
      answer(200, []),
      answer(403, { message: 'Issue is locked' }),
      answer(403, { message: 'Issue is locked' }),
    ]);

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: 'Say which scopes.',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining(`put it on ${LINK} again by hand`),
    });
  });

  it('gives the reason of GitHub when the Feature was not submitted and the label is not there', async () => {
    const { fetch, sent } = fakeGitHub([answer(404, { message: 'Label does not exist' })]);

    const result = await requestChangesOnGitHubIssue(options(fetch), 'acme/shop', {
      feature: 'stores',
      comment: 'Say which scopes.',
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining('GitHub said: Label does not exist. Nothing was changed.'),
    });
    expect(sent.map(({ method }) => method)).toEqual(['DELETE']);
  });
});
