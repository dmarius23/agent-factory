import { describe, expect, it } from 'vitest';
import { approveInJira, requestChangesInJira } from './index.js';
import type { HttpAnswer, HttpFetch } from './index.js';

const ANA = { ok: true, email: 'ana@example.com', token: 'tok-1' } as const;
// base64 of "ana@example.com:tok-1"
const ANA_AUTHORIZATION = 'Basic YW5hQGV4YW1wbGUuY29tOnRvay0x';
const statuses = {
  specAwaitingApproval: 'Spec awaiting approval',
  specApproved: 'Breakdown awaiting approval',
  breakdownApproved: 'Ready',
  dropped: 'Dropped',
};
const TRANSITIONS = {
  transitions: [
    { id: '11', name: 'Back to Spec in progress', to: { name: 'Spec in progress' } },
    { id: '21', name: 'Approve spec', to: { name: 'Breakdown awaiting approval' } },
    { id: '31', name: 'Approve breakdown', to: { name: 'Ready' } },
  ],
};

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

/** A fake Jira: gives the answers in order for the writes and always lists the transitions. */
function fakeJira(
  writes: (HttpAnswer | Error)[],
  listing: HttpAnswer = answer(200, TRANSITIONS),
): { fetch: HttpFetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const queue = [...writes];
  const fetch: HttpFetch = (url, init) => {
    const method = init?.method ?? 'GET';
    sent.push({
      method,
      url,
      authorization: init?.headers?.Authorization,
      body: init?.body === undefined ? undefined : JSON.parse(init.body),
    });
    if (method === 'GET') return Promise.resolve(listing);
    const next = queue.shift() ?? answer(204);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { fetch, sent };
}

const base = { credentials: ANA, site: 'example.atlassian.net', epic: 'AF-22', statuses };
const TRANSITIONS_URL = 'https://example.atlassian.net/rest/api/3/issue/AF-22/transitions';

describe('approveInJira', () => {
  it.each([
    ['spec', '21'],
    ['breakdown', '31'],
  ] as const)('approves a %s with the transition that leads to its status', async (what, id) => {
    const { fetch, sent } = fakeJira([answer(204)]);
    const result = await approveInJira({ ...base, fetch, approve: what });
    expect(result).toEqual({ ok: true });
    expect(sent.map(({ method, url }) => [method, url])).toEqual([
      ['GET', TRANSITIONS_URL],
      ['POST', TRANSITIONS_URL],
    ]);
    expect(sent[1]?.body).toEqual({ transition: { id } });
  });

  it('sends every request with the credentials of the person', async () => {
    const { fetch, sent } = fakeJira([answer(204)]);
    await approveInJira({ ...base, fetch, approve: 'spec' });
    expect(sent.map(({ authorization }) => authorization)).toEqual([
      ANA_AUTHORIZATION,
      ANA_AUTHORIZATION,
    ]);
  });

  it('goes through the gateway of Atlassian for a scoped token', async () => {
    const { fetch, sent } = fakeJira([answer(204)]);
    await approveInJira({
      ...base,
      credentials: { ...ANA, cloudId: 'cloud-1' },
      fetch,
      approve: 'spec',
    });
    expect(sent[1]?.url).toBe(
      'https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/issue/AF-22/transitions',
    );
  });

  it('writes nothing when no transition leads to the status', async () => {
    const { fetch, sent } = fakeJira([], answer(200, { transitions: [] }));
    const result = await approveInJira({ ...base, fetch, approve: 'spec' });
    expect(result).toEqual({
      ok: false,
      reason:
        'AF-22 cannot move to "Breakdown awaiting approval" from where it is now. Check the Epic status in Jira, and the "epicStatuses" under "tracker" in docs/agents/issue-tracker.md.',
    });
    expect(sent.map(({ method }) => method)).toEqual(['GET']);
  });

  it.each([
    [400, { errorMessages: ['Only the product owner may approve.'], errors: {} }],
    [403, { errorMessages: ['Only the product owner may approve.'] }],
    [400, { errors: { resolution: 'Only the product owner may approve.' } }],
  ])(
    'gives the reason of Jira when it answers %s, and sends nothing more',
    async (status, body) => {
      const { fetch, sent } = fakeJira([answer(status, body)]);
      const result = await approveInJira({ ...base, fetch, approve: 'spec' });
      expect(result).toEqual({
        ok: false,
        reason: 'Jira refused: Only the product owner may approve.',
      });
      expect(sent.filter(({ method }) => method === 'POST')).toHaveLength(1);
    },
  );

  it('says what to do when Jira refuses without a reason', async () => {
    const { fetch } = fakeJira([answer(403, {})]);
    expect(await approveInJira({ ...base, fetch, approve: 'spec' })).toEqual({
      ok: false,
      reason:
        'Jira does not let this account change the issue "AF-22". Ask the Jira administrator who may approve.',
    });
  });

  it.each([
    [401, 'Jira rejected the Atlassian email and API token.'],
    [404, 'Jira has no issue "AF-22" on example.atlassian.net.'],
  ])('reports a %s from reading the transitions', async (status, start) => {
    const { fetch } = fakeJira([], answer(status));
    const result = await approveInJira({ ...base, fetch, approve: 'spec' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason.startsWith(start)).toBe(true);
  });

  it('tries once more after a conflict, and succeeds when the second try does', async () => {
    const { fetch, sent } = fakeJira([answer(409), answer(204)]);
    expect(await approveInJira({ ...base, fetch, approve: 'spec' })).toEqual({ ok: true });
    expect(sent.filter(({ method }) => method === 'POST')).toHaveLength(2);
  });

  it('reports after a second conflict and does not try a third time', async () => {
    const { fetch, sent } = fakeJira([answer(409), answer(409), answer(204)]);
    const result = await approveInJira({ ...base, fetch, approve: 'spec' });
    expect(result).toEqual({
      ok: false,
      reason:
        'Jira reported a conflict twice: somebody else changed AF-22 at the same moment. Refresh the board and look at the Epic before you try again.',
    });
    expect(sent.filter(({ method }) => method === 'POST')).toHaveLength(2);
  });

  it('reports a network failure with the site', async () => {
    const { fetch } = fakeJira([new Error('offline')]);
    expect(await approveInJira({ ...base, fetch, approve: 'spec' })).toEqual({
      ok: false,
      reason:
        'Jira could not be reached at example.atlassian.net. Check the network, then act again: nothing was changed that you can see.',
    });
  });
});

describe('requestChangesInJira', () => {
  it('moves the Epic back to Spec in progress with the comment in the same request', async () => {
    const { fetch, sent } = fakeJira([answer(204)]);
    const result = await requestChangesInJira({
      ...base,
      fetch,
      comment: 'Please add the Out of scope list.\nS12 needs a Traces to line.',
    });
    expect(result).toEqual({ ok: true });
    expect(sent[1]?.method).toBe('POST');
    expect(sent[1]?.url).toBe(TRANSITIONS_URL);
    expect(sent[1]?.authorization).toBe(ANA_AUTHORIZATION);
    expect(sent[1]?.body).toEqual({
      transition: { id: '11' },
      update: {
        comment: [
          {
            add: {
              body: {
                type: 'doc',
                version: 1,
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Please add the Out of scope list.' }],
                  },
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'S12 needs a Traces to line.' }],
                  },
                ],
              },
            },
          },
        ],
      },
    });
  });

  it('uses the name given for the status when the project calls it otherwise', async () => {
    const { fetch, sent } = fakeJira([answer(204)], {
      ...answer(200),
      json: () =>
        Promise.resolve({ transitions: [{ id: '5', name: 'Rework', to: { name: 'Draft' } }] }),
    });
    await requestChangesInJira({ ...base, fetch, comment: 'No.', specInProgress: 'Draft' });
    expect((sent[1]?.body as { transition: unknown }).transition).toEqual({ id: '5' });
  });

  it.each(['', '   \n '])('asks for a comment and sends nothing when it is %j', async (comment) => {
    const { fetch, sent } = fakeJira([]);
    const result = await requestChangesInJira({ ...base, fetch, comment });
    expect(result).toEqual({
      ok: false,
      reason: 'Write a comment that says what to change: the author reads it in Jira.',
    });
    expect(sent).toEqual([]);
  });

  it('gives the reason of Jira when it refuses, and the comment is not added alone', async () => {
    const { fetch, sent } = fakeJira([answer(403, { errorMessages: ['Not allowed.'] })]);
    const result = await requestChangesInJira({ ...base, fetch, comment: 'Fix S3.' });
    expect(result).toEqual({ ok: false, reason: 'Jira refused: Not allowed.' });
    expect(sent.map(({ method, url }) => [method, url])).toEqual([
      ['GET', TRANSITIONS_URL],
      ['POST', TRANSITIONS_URL],
    ]);
  });

  it('tries once more after a conflict', async () => {
    const { fetch, sent } = fakeJira([answer(409), answer(204)]);
    expect(await requestChangesInJira({ ...base, fetch, comment: 'Fix S3.' })).toEqual({
      ok: true,
    });
    expect(sent.filter(({ method }) => method === 'POST')).toHaveLength(2);
  });
});
