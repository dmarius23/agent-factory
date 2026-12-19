import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type {
  BranchFacts,
  CodeFacts,
  CommitFacts,
  PersonFacts,
  PullRequestFacts,
} from '../core/index.js';
import type { CommitCache } from './cache.js';
import { noCredentials, refusal } from './failures.js';
import type { Unavailable } from './failures.js';
import { API, allOf, githubGetter, githubToken } from './github-http.js';
import { NO_CREDENTIAL } from './spec-pull-requests.js';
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
  /** Keeps the facts of each commit of the default branch, which never change. Without it, every commit is read each time. */
  commitCache?: CommitCache;
}

/** The reason a read failed, in words that say what to do: the caller returns it as `unavailable`. */
class Refused extends Error {
  constructor(readonly reading: Unavailable) {
    super(reading.unavailable);
  }
}

const ONE_MINUTE = 60_000;
const FIELD = '\u001f';
const RECORD = '\u001e';
/** Anything that looks like a Ticket ID, valid or not: `core` judges what the text cites. */
const LOOKS_LIKE_A_TICKET_ID = /[A-Za-z][A-Za-z0-9-]*\.[Tt]\d/;

interface Pull {
  number: number;
  head?: { ref?: string };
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
    const token = await githubToken(options);
    if (token === undefined) {
      return noCredentials(NO_CREDENTIAL);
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
          failure: 'not-found',
          unavailable: `The local clone has no copy of the branch "${defaultBranch}" of the remote "${remote}". Check "default-branch" under "code" in docs/agents/issue-tracker.md, and that the remote "${remote}" is the repository ${repository}.`,
        };
      }

      const base = `https://github.com/${repository}`;
      const { drift } = configuration;
      const commits: CommitFacts[] =
        drift === undefined
          ? (await commitsOf(options.git, [defaultRef])).map(([sha, message]) => ({
              message,
              onDefaultBranch: true,
              link: `${base}/commit/${sha}`,
            }))
          : await commitsAfter(options, token, repository, defaultRef, drift.since);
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
      const driftFacts: Partial<CodeFacts> = {};
      if (drift !== undefined) {
        driftFacts.driftSince = drift.since;
        driftFacts.files = (await options.git(['ls-tree', '-r', '--name-only', '-z', defaultRef]))
          .split('\0')
          .filter((path) => path !== '');
        try {
          const text = await options.git(['show', `${defaultRef}:${drift.acceptedCommitsFile}`]);
          driftFacts.acceptedCommits = {
            text,
            link: `${base}/blob/${defaultBranch}/${drift.acceptedCommitsFile}`,
          };
        } catch {
          // The default branch has no such file: no commit is accepted.
        }
      }
      return {
        facts: { code: { unmergedBranches, commits, openPullRequests, ...driftFacts } },
      };
    } catch (error) {
      if (error instanceof Refused) return error.reading;
      return {
        failure: 'no-network',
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

/**
 * The commits of the default branch after the baseline, the newest first, with the facts the
 * drift rule needs, and then the baseline itself with no paths, so that `core` can tell where the
 * judging stops. A commit that the cache holds is not read again; one that is read is kept. When
 * the clone has no commit of the default branch that fits the baseline, no commit is given, and
 * `core` reports that the baseline was not found.
 */
async function commitsAfter(
  options: CodeStoreOptions,
  token: string,
  repository: string,
  defaultRef: string,
  since: string,
): Promise<CommitFacts[]> {
  let baseline: string;
  try {
    baseline = (
      await options.git(['rev-parse', '--verify', '--quiet', `${since}^{commit}`])
    ).trim();
    await options.git(['merge-base', '--is-ancestor', baseline, defaultRef]);
  } catch {
    return [];
  }
  const out = await options.git([
    'log',
    `--format=%H${FIELD}%P${FIELD}%an${FIELD}%ae${FIELD}%ct${FIELD}%B${RECORD}`,
    `${baseline}..${defaultRef}`,
  ]);
  const get = githubGetter(
    options.fetch,
    token,
    `${API}/repos/${repository}`,
    (status) => new Refused(refusal('GitHub', status, { kind: 'repository', key: repository })),
  );
  const facts: CommitFacts[] = [];
  for (const entry of out.split(RECORD)) {
    if (entry.trim() === '') continue;
    const [sha = '', parents = '', name = '', email = '', seconds = '0', message = ''] = entry
      .trim()
      .split(FIELD);
    const kept = options.commitCache?.get(repository, sha);
    if (kept !== undefined) {
      facts.push(kept);
      continue;
    }
    const parentIds = parents.split(' ').filter((parent) => parent !== '');
    const paths = (
      await options.git([
        'diff-tree',
        '-r',
        '--name-only',
        '--no-commit-id',
        '-z',
        ...(parentIds.length === 0 ? ['--root', sha] : [`${sha}^1`, sha]),
      ])
    )
      .split('\0')
      .filter((path) => path !== '');
    const pulls = await get<Pull[]>(`/commits/${sha}/pulls?per_page=100`);
    const pull = pulls.find(({ title }) => title !== undefined);
    const read: CommitFacts = {
      id: sha,
      message: message.trim(),
      author: { name, account: email },
      date: new Date(Number(seconds) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
      paths,
      ...(parentIds.length > 1 ? { merge: true } : {}),
      ...(pull === undefined
        ? {}
        : { pullRequest: { title: pull.title ?? '', branch: pull.head?.ref ?? '' } }),
      onDefaultBranch: true,
      link: `https://github.com/${repository}/commit/${sha}`,
    };
    options.commitCache?.set(repository, sha, read);
    facts.push(read);
  }
  const subject = (await options.git(['log', '-1', '--format=%s', baseline])).trim();
  facts.push({
    id: baseline,
    message: subject,
    onDefaultBranch: true,
    link: `https://github.com/${repository}/commit/${baseline}`,
  });
  return facts;
}

async function pullRequestsOf(
  options: CodeStoreOptions,
  token: string,
  repository: string,
): Promise<PullRequestFacts[]> {
  const get = githubGetter(
    options.fetch,
    token,
    `${API}/repos/${repository}`,
    (status) => new Refused(refusal('GitHub', status, { kind: 'repository', key: repository })),
  );
  const pageSize = options.pageSize ?? 100;
  const pulls = await allOf<Pull>(get, '/pulls?state=open', pageSize);

  const facts: PullRequestFacts[] = [];
  for (const pull of pulls) {
    const title = pull.title ?? '';
    if (!LOOKS_LIKE_A_TICKET_ID.test(title)) continue;
    const reviews = await get<Review[]>(`/pulls/${pull.number}/reviews?per_page=100`);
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
