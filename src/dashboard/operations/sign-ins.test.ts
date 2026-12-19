import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../core/index.js';
import type { HttpFetch } from '../../stores/index.js';
import { signInReader } from './sign-ins.js';

const CONFIGURATION = {
  ...sampleProject().configuration,
  tracker: { kind: 'jira' as const, site: 'example.atlassian.net', project: 'SHOP' },
  specStore: {
    kind: 'confluence' as const,
    site: 'example.atlassian.net',
    space: 'SHOP',
    parentPage: '1',
  },
  code: { gitHost: 'github' as const, repository: 'acme/shop', defaultBranch: 'main' },
};

const ENVIRONMENT = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-secret-1' };

/** The answers of Atlassian and GitHub for who the token belongs to, by address. */
function fakeFetch(answers: Record<string, { status: number; body?: unknown } | 'down'>) {
  const asked: string[] = [];
  const fetch: HttpFetch = (url) => {
    asked.push(url);
    const answer = answers[url];
    if (answer === undefined || answer === 'down') return Promise.reject(new Error('offline'));
    return Promise.resolve({ status: answer.status, json: () => Promise.resolve(answer.body) });
  };
  return { fetch, asked };
}

const MYSELF = 'https://example.atlassian.net/rest/api/3/myself';
const GITHUB_USER = 'https://api.github.com/user';

function reader(
  answers: Parameters<typeof fakeFetch>[0],
  environment: Record<string, string | undefined> = ENVIRONMENT,
  loginToken: () => Promise<string | undefined> = () => Promise.resolve('gho_secret'),
) {
  const { fetch, asked } = fakeFetch(answers);
  return {
    asked,
    read: signInReader({ configuration: () => CONFIGURATION, environment, fetch, loginToken }),
  };
}

describe('who the person is signed in as', () => {
  it('is the Atlassian account and the GitHub login of the stores of the project', async () => {
    const { read } = reader({
      [MYSELF]: { status: 200, body: { emailAddress: 'ana@example.com', displayName: 'Ana Pop' } },
      [GITHUB_USER]: { status: 200, body: { login: 'anapop' } },
    });

    expect(await read()).toEqual([
      { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' },
      { system: 'GitHub', state: 'signed-in', identity: 'anapop' },
    ]);
  });

  it('says how to fix a missing Atlassian credential and does not ask Atlassian', async () => {
    const { read, asked } = reader(
      { [GITHUB_USER]: { status: 200, body: { login: 'anapop' } } },
      {},
    );

    const [atlassian] = await read();

    expect(atlassian).toMatchObject({ system: 'Atlassian', state: 'not-signed-in' });
    expect(atlassian?.fix).toContain('ATLASSIAN_EMAIL');
    expect(asked).toEqual([GITHUB_USER]);
  });

  it('says how to fix a token that the system rejected', async () => {
    const { read } = reader({
      [MYSELF]: { status: 401 },
      [GITHUB_USER]: { status: 401 },
    });

    const [atlassian, github] = await read();

    expect(atlassian).toMatchObject({ state: 'not-signed-in' });
    expect(atlassian?.fix).toContain('expired');
    expect(github).toMatchObject({ state: 'not-signed-in' });
    expect(github?.fix).toContain('gh auth login');
  });

  it('is unknown when the system cannot be reached', async () => {
    const { read } = reader({ [MYSELF]: 'down', [GITHUB_USER]: 'down' });

    expect(await read()).toEqual([
      { system: 'Atlassian', state: 'unknown' },
      { system: 'GitHub', state: 'unknown' },
    ]);
  });

  it('never holds a token or a password', async () => {
    const { read } = reader({ [MYSELF]: { status: 401 }, [GITHUB_USER]: { status: 401 } });

    const text = JSON.stringify(await read());

    expect(text).not.toContain('tok-secret-1');
    expect(text).not.toContain('gho_secret');
  });

  it('asks a system once it has said who the person is', async () => {
    const { read, asked } = reader({
      [MYSELF]: { status: 200, body: { emailAddress: 'ana@example.com' } },
      [GITHUB_USER]: { status: 200, body: { login: 'anapop' } },
    });

    await read();
    await read();

    expect(asked).toEqual([MYSELF, GITHUB_USER]);
  });

  it('asks about nothing when the project is not set up', async () => {
    const { fetch, asked } = fakeFetch({});
    const read = signInReader({
      configuration: () => undefined,
      environment: ENVIRONMENT,
      fetch,
      loginToken: () => Promise.resolve(undefined),
    });

    expect(await read()).toEqual([]);
    expect(asked).toEqual([]);
  });
});
