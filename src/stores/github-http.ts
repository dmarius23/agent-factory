import { refusal, writeAdvice } from './failures.js';
import type { HttpFetch } from './recording.js';

/**
 * Everything the stores share to talk to GitHub over HTTP: the token, the headers, the GET that
 * throws when GitHub says no, and the `page=N` paging. The words of a failure are not here: they
 * are made by `failures.ts`.
 */
export const API = 'https://api.github.com';

/** What the token of GitHub is looked for in. */
export interface TokenSources {
  /** The environment variables, with the personal access token of GitHub when there is no login. */
  environment: Record<string, string | undefined>;
  /** The token of the GitHub command-line login of the person, or nothing when there is none. */
  loginToken: () => Promise<string | undefined>;
}

/** The personal access token of the environment (GH_TOKEN, else GITHUB_TOKEN), or nothing. */
export function tokenFromEnvironment(
  environment: Record<string, string | undefined>,
): string | undefined {
  return [environment.GH_TOKEN, environment.GITHUB_TOKEN]
    .map((value) => value?.trim())
    .find((value) => value !== undefined && value !== '');
}

/** The token of the login of the person, else the one of the environment, else nothing. */
export async function githubToken(sources: TokenSources): Promise<string | undefined> {
  return (await sources.loginToken()) ?? tokenFromEnvironment(sources.environment);
}

/** The headers of a request to GitHub, with the extra ones the request needs. */
export function githubHeaders(
  token: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

/**
 * Asks GitHub for something that is read, under `base` (an address without its end slash). When
 * GitHub does not answer 200, throws what `refuse` makes of the status.
 */
export function githubGetter(
  fetch: HttpFetch,
  token: string,
  base: string,
  refuse: (status: number) => Error,
): <Answer>(path: string) => Promise<Answer> {
  return async <Answer>(path: string): Promise<Answer> => {
    const answer = await fetch(`${base}${path}`, { method: 'GET', headers: githubHeaders(token) });
    if (answer.status !== 200) throw refuse(answer.status);
    return (await answer.json()) as Answer;
  };
}

/** Every item of a list that GitHub gives a page at a time. */
export async function allOf<Item>(
  get: <Answer>(path: string) => Promise<Answer>,
  path: string,
  pageSize: number,
): Promise<Item[]> {
  const items: Item[] = [];
  const joint = path.includes('?') ? '&' : '?';
  for (let page = 1; ; page += 1) {
    const found = await get<Item[]>(`${path}${joint}per_page=${pageSize}&page=${page}`);
    items.push(...found);
    if (found.length < pageSize) return items;
  }
}

/**
 * Why GitHub did not take a write, in words that say what to do. 401 and 429 are worded by
 * `refusal`; for any other status GitHub's own message is given, with `ability` when it is 403 or 404. `outcome` says what was or was not done, and ends the sentence.
 */
export async function whyNotWritten(
  answer: { status: number; json: () => Promise<unknown> },
  repository: string,
  write: { outcome: string; ability: string; needs: string },
): Promise<string> {
  if (answer.status === 401 || answer.status === 429) {
    const { unavailable } = refusal('GitHub', answer.status, {
      kind: 'repository',
      key: repository,
    });
    return `${unavailable} ${write.outcome}`;
  }
  let message = '';
  try {
    message = String(((await answer.json()) as { message?: string }).message ?? '');
  } catch {
    // The answer has no reason to give.
  }
  const reason = message === '' ? `GitHub answered ${answer.status}` : `GitHub said: ${message}`;
  return `${reason}. ${write.outcome}${writeAdvice(answer.status, write.ability, write.needs)}`;
}
