import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type {
  ApprovalFacts,
  PersonFacts,
  RequirementsListFacts,
  SpecFacts,
} from '../core/index.js';
import { atlassianCredentials, atlassianRequest } from './atlassian-credentials.js';
import { approvalsFromJira } from './jira-approvals.js';
import type { PageVersion } from './jira-approvals.js';
import type { HttpFetch } from './recording.js';
import { linesOfRichText } from './rich-text.js';

/** What the Confluence store needs from the machine it runs on. Tests give it a replay of a recording. */
export interface ConfluenceStoreOptions {
  /** The `fetch` to ask Confluence with. */
  fetch: HttpFetch;
  /** The environment variables, with the Atlassian email and API token. */
  environment: Record<string, string | undefined>;
  /** How many pages one answer of the list of child pages holds. Without it, 100. */
  pageSize?: number;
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

interface Page {
  id: string;
  title?: string;
  version?: { number?: number; createdAt?: string; authorId?: string };
  body?: { atlas_doc_format?: { value?: unknown } };
  _links?: { webui?: string };
}

/** The reason a read failed, in words that say what to do: the caller returns it as `unavailable`. */
class Refused extends Error {}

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
    if (!credentials.ok) return { unavailable: credentials.reason };

    const { site, space, parentPage, requirementsPage } = specStore;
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
      if (answer.status !== 200)
        throw new Refused(whyRefused(answer.status, whichPage, setting, site, space));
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
      const { tracker } = configuration;
      let approvals: ApprovalFacts | undefined;
      if (tracker?.kind === 'jira' && tracker.epicStatuses !== undefined) {
        const read = await approvalsFromJira({
          fetch: options.fetch,
          credentials,
          site: tracker.site,
          project: tracker.project,
          statuses: tracker.epicStatuses,
          pageSize: options.pageSize ?? 100,
          specPages,
          versionsOf: (pageId) => versionsOf(get, pageId, options.pageSize ?? 100),
        });
        if ('unavailable' in read) return { unavailable: read.unavailable };
        approvals = read.approvals;
      }
      return {
        facts: {
          specStore: { specs, ...(requirements ? { requirements } : {}) },
          ...(approvals === undefined ? {} : { approvals }),
        },
      };
    } catch (error) {
      if (error instanceof Refused) return { unavailable: error.message };
      return {
        unavailable: `Confluence could not be reached at ${site}. Check the network and the "site" under "spec-store" in docs/agents/issue-tracker.md.`,
      };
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

function whyRefused(
  status: number,
  page: string,
  setting: string,
  site: string,
  space: string,
): string {
  switch (status) {
    case 401:
      return 'Confluence rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.';
    case 403:
      return `Confluence does not let this account read the page ${page} of the space "${space}". Ask for read access to the space.`;
    case 404:
      return `Confluence has no page ${page} on ${site}. Correct "${setting}" under "spec-store" in docs/agents/issue-tracker.md.`;
    case 429:
      return 'Confluence limits the requests of this account at the moment. Wait a minute and run the tool again.';
    default:
      return `Confluence answered ${status}. Run the tool again, and report it if it happens again.`;
  }
}
