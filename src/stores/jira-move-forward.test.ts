import { describe, expect, it } from 'vitest';
import { moveForwardInJira } from './index.js';
import type { HttpAnswer, HttpFetch } from './index.js';

const CREDENTIALS = { ok: true, email: 'ana@example.com', token: 'tok-1' } as const;
const LADDER = ['In build', 'In review', 'Done'];

const answer = (status: number, body: unknown = {}): HttpAnswer => ({
  status,
  json: () => Promise.resolve(body),
});

/** A fake Jira with one issue whose workflow has a transition into each next status. */
function fakeJira(start: string, offered: (status: string) => string[] = nextOf) {
  let status = start;
  const posted: string[] = [];
  const fetch: HttpFetch = (url, init) => {
    if (init?.method === 'POST') {
      const { transition } = JSON.parse(init.body ?? '{}') as { transition: { id: string } };
      status = transition.id;
      posted.push(status);
      return Promise.resolve(answer(204));
    }
    if (url.endsWith('/transitions')) {
      return Promise.resolve(
        answer(200, { transitions: offered(status).map((to) => ({ id: to, to: { name: to } })) }),
      );
    }
    return Promise.resolve(answer(200, { fields: { status: { name: status } } }));
  };
  return { fetch, posted };
}

/** Every status offers the later ones of the workflow, and "Won't Do". */
function nextOf(status: string): string[] {
  const order = ['Ready for agent', 'In build', 'In review', 'Done'];
  return [...order.slice(order.indexOf(status) + 1), "Won't Do"];
}

const base = { credentials: CREDENTIALS, site: 'example.atlassian.net', issue: 'AF-23' };

describe('moving an issue forward in Jira', () => {
  it('goes through each status on the way to the target, one move at a time', async () => {
    const jira = fakeJira('Ready for agent');

    const result = await moveForwardInJira({
      ...base,
      fetch: jira.fetch,
      ladder: LADDER,
      target: 'Done',
    });

    expect(result).toEqual({
      ok: true,
      from: 'Ready for agent',
      moved: ['In build', 'In review', 'Done'],
    });
    expect(jira.posted).toEqual(['In build', 'In review', 'Done']);
  });

  it('stops at the target when it is an earlier status', async () => {
    const jira = fakeJira('Ready for agent');

    const result = await moveForwardInJira({
      ...base,
      fetch: jira.fetch,
      ladder: LADDER,
      target: 'In build',
    });

    expect(result).toEqual({ ok: true, from: 'Ready for agent', moved: ['In build'] });
  });

  it.each(['In review', 'Done'])(
    'leaves an issue that is "%s" where it is, never moving it back',
    async (start) => {
      const jira = fakeJira(start);

      const result = await moveForwardInJira({
        ...base,
        fetch: jira.fetch,
        ladder: LADDER,
        target: 'In review',
      });

      expect(result).toEqual({ ok: true, from: start, moved: [] });
      expect(jira.posted).toEqual([]);
    },
  );

  it('reports where it stopped when Jira offers no move towards the target', async () => {
    const jira = fakeJira('Ready for agent', (status) =>
      status === 'In build' ? [] : ['In build'],
    );

    const result = await moveForwardInJira({
      ...base,
      fetch: jira.fetch,
      ladder: LADDER,
      target: 'Done',
    });

    expect(result).toEqual({
      ok: false,
      reason:
        'AF-23 is "In build" and Jira offers no move from there towards "Done". Move it in Jira.',
      moved: ['In build'],
    });
  });

  it('says the account may not move the issue when Jira answers 403', async () => {
    const fetch: HttpFetch = (url, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? answer(403)
          : url.endsWith('/transitions')
            ? answer(200, { transitions: [{ id: 'x', to: { name: 'In build' } }] })
            : answer(200, { fields: { status: { name: 'Ready for agent' } } }),
      );

    const result = await moveForwardInJira({ ...base, fetch, ladder: LADDER, target: 'Done' });

    expect(result).toEqual({
      ok: false,
      reason: 'The account may not move AF-23 in Jira.',
      moved: [],
    });
  });

  it('says so when Jira cannot be reached', async () => {
    const fetch: HttpFetch = () => Promise.reject(new Error('offline'));

    const result = await moveForwardInJira({ ...base, fetch, ladder: LADDER, target: 'Done' });

    expect(result).toEqual({
      ok: false,
      reason:
        'Jira could not be reached at example.atlassian.net. Check the network and run the sync again.',
      moved: [],
    });
  });
});
