import type { ProjectConfiguration } from '../../conventions/index.js';
import { atlassianCredentials, atlassianRequest } from '../../stores/atlassian-credentials.js';
import { githubHeaders, githubToken, API as GITHUB_API } from '../../stores/github-http.js';
import type { HttpFetch } from '../../stores/recording.js';

/** Who the person is signed in as in one system. The sign-in itself, the token, is never in it. */
export interface SignIn {
  system: 'Atlassian' | 'GitHub';
  /** `unknown` when the system could not be asked. */
  state: 'signed-in' | 'not-signed-in' | 'unknown';
  /** The Atlassian email or the GitHub login. Only when signed in. */
  identity?: string;
  /** Only when not signed in: how to fix it. */
  fix?: string;
}

/** What the reader needs from the machine. */
export interface SignInOptions {
  configuration: () => ProjectConfiguration | undefined;
  environment: Record<string, string | undefined>;
  fetch: HttpFetch;
  loginToken: () => Promise<string | undefined>;
}

const GITHUB_FIX =
  'Run "gh auth login" again, or set GH_TOKEN to a personal access token that GitHub accepts.';
const ATLASSIAN_FIX =
  'The Atlassian token was rejected or has expired (API tokens last one year at most): create a new one at id.atlassian.com, Security, API tokens, and set ATLASSIAN_API_TOKEN.';

/**
 * Asks each system of the project who the person is signed in as. An answer that said who is kept
 * for the rest of the run: who a token belongs to does not change.
 */
export function signInReader(options: SignInOptions): () => Promise<SignIn[]> {
  const known = new Map<SignIn['system'], SignIn>();
  return async () => {
    const configuration = options.configuration();
    if (configuration === undefined) return [];
    const site =
      configuration.tracker?.kind === 'jira'
        ? configuration.tracker.site
        : configuration.specStore?.kind === 'confluence'
          ? configuration.specStore.site
          : undefined;
    const usesGitHub =
      configuration.code?.gitHost === 'github' || configuration.tracker?.kind === 'github-issues';
    const lookups: [SignIn['system'], () => Promise<SignIn>][] = [];
    if (site !== undefined) lookups.push(['Atlassian', () => atlassianSignIn(options, site)]);
    if (usesGitHub) lookups.push(['GitHub', () => githubSignIn(options)]);
    return Promise.all(
      lookups.map(async ([system, ask]) => {
        const earlier = known.get(system);
        if (earlier !== undefined) return earlier;
        const signIn = await ask();
        if (signIn.state === 'signed-in') known.set(system, signIn);
        return signIn;
      }),
    );
  };
}

async function atlassianSignIn(options: SignInOptions, site: string): Promise<SignIn> {
  const credentials = atlassianCredentials(options.environment);
  if (!credentials.ok) {
    return { system: 'Atlassian', state: 'not-signed-in', fix: credentials.reason };
  }
  const { url, headers } = atlassianRequest(credentials, site, '/rest/api/3/myself');
  try {
    const answer = await options.fetch(url, { method: 'GET', headers });
    if (answer.status === 401 || answer.status === 403) {
      return { system: 'Atlassian', state: 'not-signed-in', fix: ATLASSIAN_FIX };
    }
    if (answer.status !== 200) return { system: 'Atlassian', state: 'unknown' };
    const who = (await answer.json()) as { emailAddress?: string; displayName?: string };
    const identity = who.emailAddress ?? who.displayName;
    return identity === undefined
      ? { system: 'Atlassian', state: 'unknown' }
      : { system: 'Atlassian', state: 'signed-in', identity };
  } catch {
    return { system: 'Atlassian', state: 'unknown' };
  }
}

async function githubSignIn(options: SignInOptions): Promise<SignIn> {
  const token = await githubToken(options);
  if (token === undefined) {
    return { system: 'GitHub', state: 'not-signed-in', fix: GITHUB_FIX };
  }
  try {
    const answer = await options.fetch(`${GITHUB_API}/user`, {
      method: 'GET',
      headers: githubHeaders(token),
    });
    if (answer.status === 401 || answer.status === 403) {
      return { system: 'GitHub', state: 'not-signed-in', fix: GITHUB_FIX };
    }
    if (answer.status !== 200) return { system: 'GitHub', state: 'unknown' };
    const who = (await answer.json()) as { login?: string };
    return who.login === undefined
      ? { system: 'GitHub', state: 'unknown' }
      : { system: 'GitHub', state: 'signed-in', identity: who.login };
  } catch {
    return { system: 'GitHub', state: 'unknown' };
  }
}
