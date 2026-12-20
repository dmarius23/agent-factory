import { describe, expect, it } from 'vitest';
import type { HttpAnswer, HttpFetch } from '../../stores/index.js';
import { approvalAnswer } from '../page/fixed-snapshots.js';
import { approveOperation, requestChangesOperation } from './approval.js';
import type { StoreAccess } from './approval.js';
import type { SignIn } from './sign-ins.js';

const answer = (status: number, body: unknown = {}): HttpAnswer => ({
  status,
  json: () => Promise.resolve(body),
});

interface Sent {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

const TRANSITIONS = {
  transitions: [
    { id: '11', to: { name: 'Spec in progress' } },
    { id: '21', to: { name: 'Breakdown awaiting approval' } },
    { id: '31', to: { name: 'Ready' } },
  ],
};

/** A fake Jira or GitHub that records what the local program would send, and answers with `writes` in order. */
function fakeStore(writes: (HttpAnswer | Error)[] = [], listing = answer(200, TRANSITIONS)) {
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

const ANA: SignIn = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' };

function deps(
  fetch: HttpFetch,
  configuration = {},
  environment: StoreAccess['environment'] = {
    ATLASSIAN_EMAIL: 'ana@example.com',
    ATLASSIAN_API_TOKEN: 'tok-1',
  },
) {
  const snapshot = approvalAnswer(configuration);
  return {
    reading: { snapshot: () => Promise.resolve(snapshot) },
    access: { fetch, environment, loginToken: () => Promise.resolve(undefined) },
    signIns: () => Promise.resolve([ANA]),
    epicOf: (name: string) =>
      /browse\/(SHOP-\d+)/.exec(
        snapshot.snapshot.features.find((f) => f.name === name)?.link ?? '',
      )![1]!,
  };
}

// base64 of "ana@example.com:tok-1": the store records the person whose credentials these are.
const ANA_AUTHORIZATION = 'Basic YW5hQGV4YW1wbGUuY29tOnRvay0x';

describe('the Approve operation', () => {
  it('sends the transition of the Epic to Spec approved, with the credentials of the person', async () => {
    const store = fakeStore();
    const d = deps(store.fetch);

    const result = await approveOperation(d, { feature: 'payments', subject: 'spec' });

    const url = `https://example.atlassian.net/rest/api/3/issue/${d.epicOf('payments')}/transitions`;
    expect(store.sent).toEqual([
      { method: 'GET', url, authorization: ANA_AUTHORIZATION, body: undefined },
      { method: 'POST', url, authorization: ANA_AUTHORIZATION, body: { transition: { id: '21' } } },
    ]);
    expect(result).toEqual({
      ok: true,
      feature: 'payments',
      subject: 'spec',
      verdict: 'approve',
      recordedIn: `Jira at example.atlassian.net, on the Epic ${d.epicOf('payments')}`,
      as: 'ana@example.com',
    });
  });

  it('sends the transition to the approved breakdown for a breakdown', async () => {
    const store = fakeStore();
    await approveOperation(deps(store.fetch), { feature: 'basket', subject: 'breakdown' });
    expect(store.sent.at(-1)?.body).toEqual({ transition: { id: '31' } });
  });

  it('shows the reason the store gives and records nothing when the store refuses', async () => {
    const store = fakeStore([answer(400, { errorMessages: ['The Epic has an open Question.'] })]);

    const result = await approveOperation(deps(store.fetch), {
      feature: 'payments',
      subject: 'spec',
    });

    expect(result).toEqual({
      ok: false,
      status: 409,
      reason: 'Jira refused: The Epic has an open Question.',
    });
    expect(store.sent.filter(({ method }) => method === 'POST')).toHaveLength(1);
  });

  it('sends no request to a store for a Feature that the project does not have', async () => {
    const store = fakeStore();
    const result = await approveOperation(deps(store.fetch), {
      feature: 'nothing',
      subject: 'spec',
    });
    expect(result).toEqual({
      ok: false,
      status: 404,
      reason: 'The project has no Feature named nothing.',
    });
    expect(store.sent).toEqual([]);
  });

  it('sends no request when the person has no Atlassian credential, and says what to set', async () => {
    const store = fakeStore();
    const result = await approveOperation(deps(store.fetch, {}, {}), {
      feature: 'payments',
      subject: 'spec',
    });
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      reason: expect.stringContaining('ATLASSIAN_EMAIL'),
    });
    expect(store.sent).toEqual([]);
  });

  it('sends an approving review to the pull request of a Spec that is a file', async () => {
    const store = fakeStore([
      answer(200, { html_url: 'https://github.com/acme/shop/pull/7#review-1' }),
    ]);
    const fetch: HttpFetch = (url, init) => {
      if (url.includes('/pulls?')) {
        return Promise.resolve(
          answer(200, [
            {
              number: 7,
              html_url: 'https://github.com/acme/shop/pull/7',
              created_at: '2026-12-01T00:00:00Z',
            },
          ]),
        );
      }
      if (url.includes('/pulls/7/files'))
        return Promise.resolve(answer(200, [{ filename: 'specs/payments.md' }]));
      return store.fetch(url, init);
    };
    const d = deps(
      fetch,
      { specStore: { kind: 'repository-files', folder: 'specs' } },
      { GH_TOKEN: 'gh-1' },
    );

    const result = await approveOperation(d, { feature: 'payments', subject: 'spec' });

    expect(store.sent).toEqual([
      expect.objectContaining({
        method: 'POST',
        url: 'https://api.github.com/repos/acme/shop/pulls/7/reviews',
        body: { event: 'APPROVE' },
      }),
    ]);
    expect(result).toMatchObject({
      ok: true,
      link: expect.stringContaining('github.com/acme/shop/pull/7'),
    });
  });
});

describe('the Request changes operation', () => {
  it('sends the transition back to Spec in progress with the comment, in one request', async () => {
    const store = fakeStore();
    const d = deps(store.fetch);

    const result = await requestChangesOperation(d, {
      feature: 'payments',
      comment: 'Say what happens on a refund.',
    });

    expect(store.sent.at(-1)?.body).toEqual({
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
                    content: [{ type: 'text', text: 'Say what happens on a refund.' }],
                  },
                ],
              },
            },
          },
        ],
      },
    });
    expect(result).toMatchObject({ ok: true, verdict: 'request-changes', subject: 'spec' });
  });

  it.each(['', '   \n '])(
    'refuses a request without a comment (%j) and sends nothing',
    async (comment) => {
      const store = fakeStore();
      const result = await requestChangesOperation(deps(store.fetch), {
        feature: 'payments',
        comment,
      });
      expect(result).toEqual({
        ok: false,
        status: 400,
        reason:
          'Request changes needs a comment that tells the author what to fix. Write the comment and send it again.',
      });
      expect(store.sent).toEqual([]);
    },
  );

  it('shows the reason of the store when it cannot be reached', async () => {
    const store = fakeStore([new Error('offline')]);
    const result = await requestChangesOperation(deps(store.fetch), {
      feature: 'payments',
      comment: 'Fix it.',
    });
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      reason: expect.stringContaining('could not be reached'),
    });
  });
});
