import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type { BranchFacts, CommitFacts, PersonFacts, PullRequestFacts } from '../core/index.js';
import type { HttpFetch } from './recording.js';

/** What the code store needs from the machine it runs on. Tests give it a small repository and a replay of a recording. */
export interface CodeStoreOptions {
  /** The `fetch` to ask GitHub with. */
  fetch: HttpFetch;
  /** The environment variables, with the personal access token of GitHub when there is no login. */
  environment: Record<string, string | undefined>;
  /** Runs `git` in the local clone and gives what it printed. It rejects when git fails. */
  git: (args: string[]) => Promise<string>;
  /** The token of the GitHub command-line login of the person, or nothing when there is none. */
  loginToken: () => Promise<string | undefined>;
  /** The time now in milliseconds. Without it, the clock. */
  now?: () => number;
  /** The name of the remote whose branches are read. Without it, `origin`. */
  remote?: string;
  /** How many pull requests one answer of GitHub holds. Without it, 100. */
  pageSize?: number;
}

/** The reason a read failed, in words that say what to do: the caller returns it as `unavailable`. */
class Refused extends Error {}

const ONE_MINUTE = 60_000;
const API = 'https://api.github.com';
const FIELD = '\u001f';
const RECORD = '\u001e';
/** Anything that looks like a Ticket ID, valid or not: `core` judges what the text cites. */
const LOOKS_LIKE_A_TICKET_ID = /[A-Za-z][A-Za-z0-9-]*\.[Tt]\d/;

interface Pull {
  number: number;
  title?: string;
  html_url?: string;
  user?: { login?: string };
  requested_reviewers?: { login?: string }[];
}

interface Review {
  user?: { login?: string };
  state?: string;
}

/**
 * The code store: reads the commits of the default branch and the branches that are not merged
 * from the copies of the remote branches in the local clone, after a fetch, and the open pull
 * requests from GitHub with the person's own login. It runs only commands that read, so the
 * checkout and the working tree of the person are never changed. It fetches when it starts and
 * then at most once a minute.
 */
export function createCodeSource(options: CodeStoreOptions): AsyncStoreSource {
  const now = options.now ?? (() => Date.now());
  const remote = options.remote ?? 'origin';
  let lastFetch: number | undefined;

  return async (configuration): Promise<StoreReading> => {
    const { code } = configuration;
    if (code?.gitHost !== 'github') {
      return {
        unavailable:
          'The code store reads a code store of git host "github", and this Project configuration names another one.',
      };
    }
    const { repository, defaultBranch } = code;
    const token = (await options.loginToken()) ?? tokenFromEnvironment(options.environment);
    if (token === undefined) {
      return {
        unavailable:
          'No GitHub credential: you are not signed in with the GitHub command-line tool and GH_TOKEN is not set. Run "gh auth login", or set GH_TOKEN (or GITHUB_TOKEN) to a personal access token that can read the repository, outside the repository of the project.',
      };
    }

    try {
      if (lastFetch === undefined || now() - lastFetch >= ONE_MINUTE) {
        lastFetch = now();
        try {
          await options.git(['fetch', '--prune', '--no-tags', '--no-recurse-submodules', remote]);
        } catch {
          // No network: what the last fetch left is read, and the next read tries again.
        }
      }
      const defaultRef = `refs/remotes/${remote}/${defaultBranch}`;
      try {
        await options.git(['rev-parse', '--verify', '--quiet', defaultRef]);
      } catch {
        return {
          unavailable: `The local clone has no copy of the branch "${defaultBranch}" of the remote "${remote}". Check "default-branch" under "code" in docs/agents/issue-tracker.md, and that the remote "${remote}" is the repository ${repository}.`,
        };
      }

      const base = `https://github.com/${repository}`;
      const commits: CommitFacts[] = [];
      for (const [sha, message] of await commitsOf(options.git, [defaultRef])) {
        commits.push({ message, onDefaultBranch: true, link: `${base}/commit/${sha}` });
      }
      for (const [sha, message] of await commitsOf(options.git, [
        `--remotes=${remote}`,
        '--not',
        defaultRef,
      ])) {
        commits.push({ message, onDefaultBranch: false, link: `${base}/commit/${sha}` });
      }

      const prefix = `refs/remotes/${remote}/`;
      const refs = await options.git([
        'for-each-ref',
        '--format=%(refname)',
        `--no-merged=${defaultRef}`,
        `refs/remotes/${remote}`,
      ]);
      const unmergedBranches: BranchFacts[] = refs
        .split('\n')
        .filter((ref) => ref.startsWith(prefix))
        .map((ref) => ref.slice(prefix.length))
        .filter((name) => name !== 'HEAD' && LOOKS_LIKE_A_TICKET_ID.test(name))
        .map((name) => ({ name, link: `${base}/tree/${name}` }));

      const openPullRequests = await pullRequestsOf(options, token, repository);
      return { facts: { code: { unmergedBranches, commits, openPullRequests } } };
    } catch (error) {
      if (error instanceof Refused) return { unavailable: error.message };
      return {
        unavailable:
          'The code could not be read: GitHub could not be reached or git failed. Check the network, that the project folder is a clone of the repository, and run the tool again.',
      };
    }
  };
}

/** Registers the code store for the code of git host `github`. */
export function registerCodeSource(registry: SourceRegistry, options: CodeStoreOptions): void {
  registry.registerAsync('code', 'github', createCodeSource(options));
}

export function tokenFromEnvironment(
  environment: Record<string, string | undefined>,
): string | undefined {
  return [environment.GH_TOKEN, environment.GITHUB_TOKEN]
    .map((value) => value?.trim())
    .find((value) => value !== undefined && value !== '');
}

/** The commits that cite something that looks like a Ticket, newest first, as hash and message. */
async function commitsOf(
  git: CodeStoreOptions['git'],
  revisions: string[],
): Promise<[string, string][]> {
  const out = await git(['log', `--format=%H${FIELD}%B${RECORD}`, ...revisions]);
  return out
    .split(RECORD)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .map((entry): [string, string] => {
      const [sha = '', message = ''] = entry.split(FIELD);
      return [sha, message.trim()];
    })
    .filter(([, message]) => LOOKS_LIKE_A_TICKET_ID.test(message));
}

async function pullRequestsOf(
  options: CodeStoreOptions,
  token: string,
  repository: string,
): Promise<PullRequestFacts[]> {
  const get = async <Answer>(path: string): Promise<Answer> => {
    const answer = await options.fetch(`${API}${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (answer.status !== 200) throw new Refused(whyRefused(answer.status, repository));
    return (await answer.json()) as Answer;
  };

  const pageSize = options.pageSize ?? 100;
  const pulls: Pull[] = [];
  for (let page = 1; ; page += 1) {
    const found = await get<Pull[]>(
      `/repos/${repository}/pulls?state=open&per_page=${pageSize}&page=${page}`,
    );
    pulls.push(...found);
    if (found.length < pageSize) break;
  }

  const facts: PullRequestFacts[] = [];
  for (const pull of pulls) {
    const title = pull.title ?? '';
    if (!LOOKS_LIKE_A_TICKET_ID.test(title)) continue;
    const reviews = await get<Review[]>(
      `/repos/${repository}/pulls/${pull.number}/reviews?per_page=100`,
    );
    const logins = [
      ...(pull.requested_reviewers ?? []).map((person) => person.login),
      ...reviews.filter(({ state }) => state !== 'PENDING').map(({ user }) => user?.login),
    ];
    const reviewers: PersonFacts[] = [];
    for (const login of logins) {
      if (login === undefined || login === pull.user?.login) continue;
      if (!reviewers.some(({ account }) => account === login)) {
        reviewers.push({ name: login, account: login });
      }
    }
    facts.push({
      title,
      reviewers,
      link: pull.html_url ?? `https://github.com/${repository}/pull/${pull.number}`,
    });
  }
  return facts;
}

function whyRefused(status: number, repository: string): string {
  switch (status) {
    case 401:
      return 'GitHub rejected the token. If you use the GitHub command-line tool, run "gh auth login" again; otherwise the personal access token in GH_TOKEN is wrong or has expired, so create a new one.';
    case 403:
      return `GitHub does not let this account read the pull requests of ${repository}. Ask for read access to the repository, or, for a personal access token, allow it to read pull requests (and authorise it for the organisation if it has single sign-on).`;
    case 404:
      return `GitHub has no repository ${repository}, or this account cannot see it. Correct "repository" under "code" in docs/agents/issue-tracker.md, or ask for read access.`;
    case 429:
      return 'GitHub limits the requests of this account at the moment. Wait a minute and run the tool again.';
    default:
      return `GitHub answered ${status}. Run the tool again, and report it if it happens again.`;
  }
}
