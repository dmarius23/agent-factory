import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type {
  ApprovalFacts,
  InventoryFacts,
  PersonFacts,
  RequirementsListFacts,
  SpecFacts,
  UnreadableSource,
} from '../core/index.js';
import { atlassianCredentials, atlassianRequest } from './atlassian-credentials.js';
import { noCredentials, refusal, unreachable } from './failures.js';
import type { Unavailable } from './failures.js';
import { approvalsFromGitHubLabels } from './github-issue-approvals.js';
import { approvalsFromLocalMarkdown } from './approvals-from-local-markdown.js';
import { issuesGet } from './github-issues-store.js';
import { approvalsFromJira } from './jira-approvals.js';
import type { PageVersion } from './jira-approvals.js';
import type { HttpFetch } from './recording.js';
import { linesOfRichText } from './rich-text.js';
import { originOfSpec } from './spec-origin.js';
import { NO_CREDENTIAL, githubToken } from './spec-pull-requests.js';

/** What the Confluence store needs from the machine it runs on. Tests give it a replay of a recording. */
export interface ConfluenceStoreOptions {
  /** The `fetch` to ask Confluence with. */
  fetch: HttpFetch;
  /** The environment variables, with the Atlassian email and API token. */
  environment: Record<string, string | undefined>;
  /** How many pages one answer of the list of child pages holds. Without it, 100. */
  pageSize?: number;
  /** The token of the GitHub command-line login, to read the approvals from the labels of GitHub Issues. Without it, GH_TOKEN. */
  loginToken?: () => Promise<string | undefined>;
}

interface Child {
  id: string;
}

interface ChildrenPage {
  results?: Child[];
  _links?: { next?: string };
}

interface VersionsPage {
  results?: { number?: number; createdAt?: string }[];
  _links?: { next?: string };
}

interface SpacesPage {
  results?: { id?: string }[];
}

interface PagesPage {
  results?: Page[];
}

interface Page {
  id: string;
  title?: string;
  version?: { number?: number; createdAt?: string; authorId?: string };
  body?: { atlas_doc_format?: { value?: unknown } };
  _links?: { webui?: string };
}

/** The reason a read failed, in words that say what to do: the caller returns it as `unavailable`. */
class Refused extends Error {
  constructor(readonly reading: Unavailable) {
    super(reading.unavailable);
  }
}

const GITHUB_PAGE_SIZE = 100;
const FEATURE_ROW = /^Feature:[^\S\n]*([a-z][a-z0-9-]{0,39})[^\S\n]*$/m;

/**
 * The Confluence source: reads the pages under the parent page of the Project configuration as
 * Specs, each matched to the Feature whose short name is in its `Feature` row or line, and the
 * Requirements page, as the facts `core` asks of a Spec store.
 */
export function createConfluenceSource(options: ConfluenceStoreOptions): AsyncStoreSource {
  return async (configuration): Promise<StoreReading> => {
    const { specStore } = configuration;
    if (specStore?.kind !== 'confluence') {
      return {
        unavailable:
          'The Confluence store reads a Spec store of kind "confluence", and this Project configuration names another kind.',
      };
    }
    const credentials = atlassianCredentials(options.environment);
    if (!credentials.ok) return noCredentials(credentials.reason);

    const { site, space, parentPage, requirementsPage, inventoryPage } = specStore;
    /** Whether Confluence says there is no such space: asked only after a page was not found. */
    const spaceIsUnknown = async (): Promise<boolean> => {
      try {
        const { url, headers } = atlassianRequest(
          credentials,
          site,
          `/wiki/api/v2/spaces?keys=${encodeURIComponent(space)}`,
        );
        const answer = await options.fetch(
          credentials.cloudId === undefined ? url : url.replace('/ex/jira/', '/ex/confluence/'),
          { method: 'GET', headers },
        );
        if (answer.status !== 200) return false;
        const found = (await answer.json()) as { results?: unknown[] };
        return (found.results ?? []).length === 0;
      } catch {
        return false;
      }
    };
    const get = async <Answer>(
      path: string,
      whichPage: string,
      setting: string,
    ): Promise<Answer> => {
      const { url, headers } = atlassianRequest(credentials, site, path);
      const answer = await options.fetch(
        credentials.cloudId === undefined ? url : url.replace('/ex/jira/', '/ex/confluence/'),
        { method: 'GET', headers },
      );
      if (answer.status !== 200) {
        const subject = { kind: 'page', id: whichPage, setting, space, site } as const;
        if (answer.status === 404 && (await spaceIsUnknown())) {
          throw new Refused(refusal('Confluence', 404, { kind: 'space', key: space, site }));
        }
        throw new Refused(refusal('Confluence', answer.status, subject));
      }
      return (await answer.json()) as Answer;
    };

    try {
      const children: Child[] = [];
      let next: string | undefined =
        `/wiki/api/v2/pages/${parentPage}/children?limit=${options.pageSize ?? 100}`;
      while (next !== undefined) {
        const found: ChildrenPage = await get<ChildrenPage>(next, parentPage, 'parent-page');
        children.push(...(found.results ?? []));
        next = found._links?.next;
      }
      const names = new Map<string, Promise<PersonFacts>>();
      const personOf = (account: string | undefined): Promise<PersonFacts> => {
        const key = account ?? '';
        const known = names.get(key);
        if (known !== undefined) return known;
        const looked = nameOf(key, get);
        names.set(key, looked);
        return looked;
      };

      const specs: SpecFacts[] = [];
      const specPages = new Map<string, string>();
      for (const { id } of children) {
        const page = await readPage(get, id, parentPage, 'parent-page');
        const text = linesOfRichText(adf(page));
        const feature = FEATURE_ROW.exec(text)?.[1];
        if (feature === undefined) continue;
        specPages.set(feature, id);
        specs.push({
          feature,
          text,
          ...originOfSpec(text),
          version: String(page.version?.number ?? ''),
          editedAt: utc(page.version?.createdAt),
          editedBy: await personOf(page.version?.authorId),
          link: linkOf(site, page),
        });
      }
      let requirements: RequirementsListFacts | undefined;
      if (requirementsPage !== undefined) {
        const page = await readPage(get, requirementsPage, requirementsPage, 'requirements-page');
        requirements = { text: linesOfRichText(adf(page)), link: linkOf(site, page) };
      }
      let inventory: InventoryFacts | undefined;
      if (inventoryPage !== undefined) {
        const space = await get<SpacesPage>(
          `/wiki/api/v2/spaces?keys=${encodeURIComponent(specStore.space)}`,
          inventoryPage,
          'space',
        );
        const spaceId = space.results?.[0]?.id;
        const found =
          spaceId === undefined
            ? undefined
            : (
                await get<PagesPage>(
                  `/wiki/api/v2/pages?space-id=${encodeURIComponent(spaceId)}&title=${encodeURIComponent(inventoryPage)}&body-format=atlas_doc_format`,
                  inventoryPage,
                  'inventory-page',
                )
              ).results?.[0];
        if (found === undefined) {
          throw new Refused({
            failure: 'not-found',
            unavailable: `Confluence has no page "${inventoryPage}" in the space "${specStore.space}" on ${site}. Correct "inventory-page" under "spec-store" in docs/agents/issue-tracker.md, or leave it out when the Project replaces no legacy system.`,
          });
        }
        inventory = {
          text: linesOfRichText(adf(found)),
          version: String(found.version?.number ?? ''),
          link: linkOf(site, found),
        };
      }
      const { tracker } = configuration;
      let approvals: ApprovalFacts | undefined;
      let approvalsUnreadable: UnreadableSource | undefined;
      const pageSize = options.pageSize ?? 100;
      const versionsOfPage = (pageId: string): Promise<PageVersion[]> =>
        versionsOf(get, pageId, pageSize);
      let read: { approvals: ApprovalFacts } | Unavailable | undefined;
      if (tracker?.kind === 'jira' && tracker.epicStatuses !== undefined) {
        read = await approvalsFromJira({
          fetch: options.fetch,
          credentials,
          site: tracker.site,
          project: tracker.project,
          statuses: tracker.epicStatuses,
          pageSize,
          specPages,
          versionsOf: versionsOfPage,
        });
      } else if (tracker?.kind === 'github-issues') {
        const github = {
          fetch: options.fetch,
          environment: options.environment,
          loginToken: options.loginToken ?? (async () => undefined),
        };
        const token = await githubToken(github);
        read =
          token === undefined
            ? noCredentials(NO_CREDENTIAL)
            : await approvalsFromGitHubLabels({
                get: issuesGet(github, token, tracker.repository),
                repository: tracker.repository,
                // GitHub gives 100 items a page at most, whatever page size Confluence is asked for.
                pageSize: GITHUB_PAGE_SIZE,
                specPages,
                versionsOf: versionsOfPage,
              });
      } else if (tracker?.kind === 'local-markdown') {
        read = await approvalsFromLocalMarkdown(
          {
            fetch: options.fetch,
            environment: options.environment,
            loginToken: options.loginToken ?? (async () => undefined),
            // GitHub gives 100 items a page at most, whatever page size Confluence is asked for.
            pageSize: GITHUB_PAGE_SIZE,
          },
          configuration,
          { specs: true },
        );
      }
      if (read !== undefined && 'unavailable' in read) {
        // The Specs were read: only the approvals, which the Tracker keeps, are missing.
        approvalsUnreadable = {
          source: 'approvals',
          reason: read.unavailable,
          failure: read.failure,
        };
      } else if (read !== undefined) {
        approvals = read.approvals;
      }
      return {
        facts: {
          specStore: {
            specs,
            ...(inventory ? { inventory } : {}),
            ...(requirements ? { requirements } : {}),
          },
          ...(approvals === undefined ? {} : { approvals }),
        },
        ...(approvalsUnreadable === undefined ? {} : { unreadable: [approvalsUnreadable] }),
      };
    } catch (error) {
      if (error instanceof Refused) return error.reading;
      return unreachable('Confluence', site, 'spec-store');
    }
  };
}

/** Registers the Confluence source for the Spec stores of kind `confluence`. */
export function registerConfluenceSource(
  registry: SourceRegistry,
  options: ConfluenceStoreOptions,
): void {
  registry.registerAsync('spec-store', 'confluence', createConfluenceSource(options));
}

type Get = <Answer>(path: string, whichPage: string, setting: string) => Promise<Answer>;

function readPage(get: Get, id: string, whichPage: string, setting: string): Promise<Page> {
  return get<Page>(
    `/wiki/api/v2/pages/${id}?body-format=atlas_doc_format`,
    id === whichPage ? whichPage : id,
    setting,
  );
}

/** The versions of a page, which Confluence gives a page at a time. */
async function versionsOf(get: Get, pageId: string, pageSize: number): Promise<PageVersion[]> {
  const versions: PageVersion[] = [];
  let next: string | undefined = `/wiki/api/v2/pages/${pageId}/versions?limit=${pageSize}`;
  while (next !== undefined) {
    const found: VersionsPage = await get<VersionsPage>(next, pageId, 'parent-page');
    for (const { number, createdAt } of found.results ?? []) {
      if (number !== undefined && createdAt !== undefined) versions.push({ number, createdAt });
    }
    next = found._links?.next;
  }
  return versions;
}

/** The body of a page as the document it holds. The v2 API gives it as a string of JSON. */
function adf(page: Page): unknown {
  const value = page.body?.atlas_doc_format?.value;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return '';
  }
}

async function nameOf(account: string, get: Get): Promise<PersonFacts> {
  if (account === '') return { name: 'unknown', account: 'unknown' };
  try {
    const user = await get<{ displayName?: string; publicName?: string }>(
      `/wiki/rest/api/user?accountId=${encodeURIComponent(account)}`,
      account,
      'user',
    );
    return { name: user.displayName ?? user.publicName ?? account, account };
  } catch {
    return { name: account, account };
  }
}

/** A time as ISO 8601 in UTC without fractions of a second. */
function utc(time: string | undefined): string {
  const date = new Date(time ?? '');
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function linkOf(site: string, page: Page): string {
  return `https://${site}/wiki${page._links?.webui ?? `/pages/viewpage.action?pageId=${page.id}`}`;
}
