import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type { QuestionFacts, TicketFacts, TrackerFacts } from '../core/index.js';
import { noCredentials } from './failures.js';
import { issuesGet, whyNotRead } from './github-issues-store.js';
import type { IssuesGet } from './github-issues-store.js';
import { folderOf, pullsWithFiles } from './local-markdown-pulls.js';
import { NO_CREDENTIAL, githubToken } from './spec-pull-requests.js';
import type { GitHubOptions } from './spec-pull-requests.js';

const FEATURE_NAME = '([a-z][a-z0-9-]{0,39})';
const FEATURE_FILE = new RegExp(`^${FEATURE_NAME}/feature\\.md$`);
const ITEM_FILE = new RegExp(`^${FEATURE_NAME}/(issues|questions)/(\\d{2,})-([^/]+)\\.md$`);
const STATUS_LINE = /^Status:[^\S\n]*(.+?)[^\S\n]*$/m;
const BLOCKED_BY = /^Blocked by:[^\S\n]*(.+)$/m;
const HEADING = /^#[^\S\n]+(.+?)[^\S\n]*$/m;
const NO_CODE =
  'The local markdown Tracker is read from GitHub, so the Project configuration needs the "code" block (git-host, repository, default-branch) in docs/agents/issue-tracker.md.';
const READ = { of: 'files', under: 'code' } as const;
const AT_ONCE = 8;

/** One file of the Tracker: where it is, which Feature it belongs to and what kind of file it is. */
interface Place {
  path: string;
  feature: string;
  kind: 'feature' | 'ticket' | 'question';
  /** The number in the file name of a Ticket or a Question. */
  number?: number;
  /** The words of the file name. */
  slug?: string;
}

/** Where a path under the folder of the Tracker belongs: the framework's layout, and nothing else. */
export function placeOf(folder: string, path: string): Place | undefined {
  if (!path.startsWith(`${folder}/`)) return undefined;
  const inside = path.slice(folder.length + 1);
  const feature = FEATURE_FILE.exec(inside)?.[1];
  if (feature !== undefined) return { path, feature, kind: 'feature' };
  const [, name, group, number, slug] = ITEM_FILE.exec(inside) ?? [];
  if (name === undefined || group === undefined) return undefined;
  return {
    path,
    feature: name,
    kind: group === 'issues' ? 'ticket' : 'question',
    number: Number(number),
    ...(slug === undefined ? {} : { slug }),
  };
}

/** A file read from GitHub: its place, the text and the link that opens it. */
interface Loaded extends Place {
  text: string;
  link: string;
}

/** The text of a file, which GitHub gives in base64. */
function decoded(content: string): string {
  const bytes = Uint8Array.from(atob(content.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes).replace(/\r\n?/g, '\n').trim();
}

/** `add-a-product` as `Add a product`. */
function titleOfSlug(slug: string): string {
  const words = slug.replace(/-+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The local markdown source: reads the Features, Tickets and Questions that are files in the
 * framework's layout under the folder of the Tracker. The files are read from the default branch
 * as it is on GitHub, and the files that open pull requests add are read as well, so that
 * everybody sees the Tickets that wait for approval. A person's working tree is never read.
 */
export function createLocalMarkdownSource(options: GitHubOptions): AsyncStoreSource {
  return async (configuration): Promise<StoreReading> => {
    const { tracker, code } = configuration;
    if (tracker?.kind !== 'local-markdown') {
      return {
        unavailable:
          'The local markdown store reads a Tracker of kind "local-markdown", and this Project configuration names another kind.',
      };
    }
    if (code?.gitHost !== 'github') return { unavailable: NO_CODE };
    const token = await githubToken(options);
    if (token === undefined) return noCredentials('GitHub', NO_CREDENTIAL);

    const { repository, defaultBranch } = code;
    const folder = folderOf(tracker.folder);
    try {
      const get = issuesGet(options, token, repository, READ);
      const pageSize = options.pageSize ?? 100;
      const tree = await get<{ tree?: { path?: string; type?: string }[]; truncated?: boolean }>(
        `/git/trees/${defaultBranch}?recursive=1`,
      );
      if (tree.truncated === true) {
        return {
          unavailable: `GitHub cuts the list of the files of ${repository} because it holds too many files, so the folder "${folder}" cannot be read whole. Keep the Tickets of finished Features in a folder of their own, or ask for support for large repositories.`,
        };
      }
      const wanted = new Map<string, { place: Place; ref: string }>();
      for (const { path, type } of tree.tree ?? []) {
        const place = type === 'blob' && path !== undefined ? placeOf(folder, path) : undefined;
        if (place !== undefined) wanted.set(place.path, { place, ref: defaultBranch });
      }
      // What waits for approval: the files that open pull requests add.
      for (const { pull, files } of await pullsWithFiles(get, 'open', folder, pageSize)) {
        for (const { filename, status } of files) {
          const place = status === 'added' ? placeOf(folder, filename) : undefined;
          if (place !== undefined && pull.head?.sha !== undefined && !wanted.has(filename)) {
            wanted.set(filename, { place, ref: pull.head.sha });
          }
        }
      }

      const loaded = await loadAll(get, repository, [...wanted.values()]);
      return {
        facts: { tracker: trackerFacts(loaded, folder, repository, defaultBranch, configuration) },
      };
    } catch (error) {
      return whyNotRead(error);
    }
  };
}

/** Registers the local markdown source for the Trackers of kind `local-markdown`. */
export function registerLocalMarkdownSource(
  registry: SourceRegistry,
  options: GitHubOptions,
): void {
  registry.registerAsync('tracker', 'local-markdown', createLocalMarkdownSource(options));
}

async function loadAll(
  get: IssuesGet,
  repository: string,
  wanted: { place: Place; ref: string }[],
): Promise<Loaded[]> {
  const loaded: Loaded[] = [];
  for (let from = 0; from < wanted.length; from += AT_ONCE) {
    const batch = wanted.slice(from, from + AT_ONCE);
    loaded.push(
      ...(await Promise.all(
        batch.map(async ({ place, ref }): Promise<Loaded> => {
          const file = await get<{ content?: string; html_url?: string }>(
            `/contents/${place.path}?ref=${ref}`,
          );
          return {
            ...place,
            text: decoded(file.content ?? ''),
            link: file.html_url ?? `https://github.com/${repository}/blob/${ref}/${place.path}`,
          };
        }),
      )),
    );
  }
  return loaded;
}

function trackerFacts(
  loaded: readonly Loaded[],
  folder: string,
  repository: string,
  branch: string,
  configuration: Parameters<AsyncStoreSource>[0],
): TrackerFacts {
  const byPath = (a: Loaded, b: Loaded): number => a.path.localeCompare(b.path);
  const names = [...new Set(loaded.map(({ feature }) => feature))].sort();
  const answered = [
    configuration.questionStatusNames?.answered ?? 'Answered',
    configuration.questionStatusNames?.closed ?? 'Closed',
  ].map((name) => name.toLowerCase());

  const tickets: TicketFacts[] = [];
  const questions: QuestionFacts[] = [];
  for (const name of names) {
    const ofFeature = loaded.filter(({ feature }) => feature === name).sort(byPath);
    const linkOfNumber = new Map(
      ofFeature
        .filter(({ kind }) => kind === 'ticket')
        .map(({ number, link }) => [number, link] as const),
    );
    for (const file of ofFeature) {
      if (file.kind === 'ticket') {
        const blockers = (BLOCKED_BY.exec(file.text)?.[1] ?? '')
          .split(/[\s,]+/)
          .flatMap((word) => (/^\d+$/.test(word) ? (linkOfNumber.get(Number(word)) ?? []) : []))
          .filter((link, at, all) => all.indexOf(link) === at);
        tickets.push({
          text: file.text,
          title: titleOfSlug(file.slug ?? ''),
          status: STATUS_LINE.exec(file.text)?.[1] ?? '',
          blockedBy: blockers,
          link: file.link,
        });
      } else if (file.kind === 'question') {
        const status = STATUS_LINE.exec(file.text)?.[1];
        questions.push({
          text: file.text,
          open: status === undefined || !answered.includes(status.toLowerCase()),
          link: file.link,
        });
      }
    }
  }
  return {
    features: names.map((name) => {
      const file = loaded.find(({ feature, kind }) => feature === name && kind === 'feature');
      return {
        record: file?.text ?? '',
        title: (file === undefined ? undefined : HEADING.exec(file.text)?.[1]) ?? name,
        dropped: file !== undefined && STATUS_LINE.exec(file.text)?.[1] === 'dropped',
        link: file?.link ?? `https://github.com/${repository}/tree/${branch}/${folder}/${name}`,
      };
    }),
    tickets,
    questions,
  };
}
