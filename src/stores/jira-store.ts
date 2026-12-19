import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type { FeatureFacts, PersonFacts, TicketFacts } from '../core/index.js';
import { atlassianCredentials, atlassianRequest } from './atlassian-credentials.js';
import type { HttpFetch } from './recording.js';
import { linesOfRichText } from './rich-text.js';

/** What the Jira store needs from the machine it runs on. Tests give it a replay of a recording. */
export interface JiraStoreOptions {
  /** The `fetch` to ask Jira with. */
  fetch: HttpFetch;
  /** The environment variables, with the Atlassian email and API token. */
  environment: Record<string, string | undefined>;
  /** How many issues one page of the search holds. Without it, 100. */
  pageSize?: number;
}

const FIELDS = ['summary', 'description', 'status', 'issuetype', 'assignee', 'parent', 'labels'];
const SEARCH_PATH = '/rest/api/3/search/jql';
const FEATURE_LINE = /^Feature:\s/;

interface JiraUser {
  accountId?: string;
  displayName?: string;
}

interface JiraIssue {
  key: string;
  fields: {
    summary?: string;
    description?: unknown;
    status?: { name?: string };
    issuetype?: { name?: string };
    assignee?: JiraUser | null;
    parent?: { key?: string };
  };
}

interface SearchPage {
  issues?: JiraIssue[];
  nextPageToken?: string;
  isLast?: boolean;
}

/**
 * The Jira source: reads the Features (Epics whose description opens with a `Feature:` line) and
 * their Tickets (the Stories under them) of the Jira project of the Project configuration, in
 * one paged search, as the facts `core` asks of a Tracker.
 */
export function createJiraSource(options: JiraStoreOptions): AsyncStoreSource {
  return async (configuration): Promise<StoreReading> => {
    const { tracker } = configuration;
    if (tracker?.kind !== 'jira') {
      return {
        unavailable:
          'The Jira store reads a Tracker of kind "jira", and this Project configuration names another kind.',
      };
    }
    const credentials = atlassianCredentials(options.environment);
    if (!credentials.ok) return { unavailable: credentials.reason };

    const issues: JiraIssue[] = [];
    let nextPageToken: string | undefined;
    try {
      do {
        const { url, headers } = atlassianRequest(credentials, tracker.site, SEARCH_PATH);
        const answer = await options.fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            jql: `project = "${tracker.project}" ORDER BY key ASC`,
            fields: FIELDS,
            maxResults: options.pageSize ?? 100,
            ...(nextPageToken === undefined ? {} : { nextPageToken }),
          }),
        });
        if (answer.status !== 200) {
          return { unavailable: whyRefused(answer.status, tracker.site, tracker.project) };
        }
        const page = (await answer.json()) as SearchPage;
        issues.push(...(page.issues ?? []));
        nextPageToken = page.isLast === false ? page.nextPageToken : undefined;
      } while (nextPageToken !== undefined);
    } catch {
      return {
        unavailable: `Jira could not be reached at ${tracker.site}. Check the network and the "site" under "tracker" in docs/agents/issue-tracker.md.`,
      };
    }
    return { facts: { tracker: trackerFacts(issues, tracker.site) } };
  };
}

/** Registers the Jira source for the Trackers of kind `jira`. */
export function registerJiraSource(registry: SourceRegistry, options: JiraStoreOptions): void {
  registry.registerAsync('tracker', 'jira', createJiraSource(options));
}

function whyRefused(status: number, site: string, project: string): string {
  switch (status) {
    case 401:
      return 'Jira rejected the Atlassian email and API token. Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.';
    case 403:
      return `Jira does not let this account read the project "${project}". Ask for read access to it.`;
    case 404:
      return `Jira has no project "${project}" on ${site}. Correct "project" under "tracker" in docs/agents/issue-tracker.md.`;
    default:
      return `Jira answered ${status}. Run the tool again, and report it if it happens again.`;
  }
}

function trackerFacts(
  issues: readonly JiraIssue[],
  site: string,
): {
  features: FeatureFacts[];
  tickets: TicketFacts[];
  questions: [];
} {
  const linkOf = (issue: JiraIssue): string => `https://${site}/browse/${issue.key}`;
  const features = issues
    .filter(({ fields }) => fields.issuetype?.name === 'Epic')
    .map((issue) => ({ issue, record: linesOfRichText(issue.fields.description) }))
    .filter(({ record }) => FEATURE_LINE.test(record));
  const epics = new Set(features.map(({ issue }) => issue.key));
  return {
    features: features.map(({ issue, record }) => ({
      record,
      title: issue.fields.summary ?? '',
      ...personOf('owner', issue.fields.assignee),
      dropped: false,
      link: linkOf(issue),
    })),
    tickets: issues
      .filter(
        ({ fields }) =>
          fields.issuetype?.name === 'Story' &&
          fields.parent?.key !== undefined &&
          epics.has(fields.parent.key),
      )
      .map((issue) => ({
        text: linesOfRichText(issue.fields.description),
        title: issue.fields.summary ?? '',
        status: issue.fields.status?.name ?? '',
        ...personOf('assignee', issue.fields.assignee),
        blockedBy: [],
        link: linkOf(issue),
      })),
    questions: [],
  };
}

function personOf<Key extends string>(
  key: Key,
  user: JiraUser | null | undefined,
): { [K in Key]?: PersonFacts } {
  if (user?.accountId === undefined) return {};
  return { [key]: { name: user.displayName ?? user.accountId, account: user.accountId } } as {
    [K in Key]?: PersonFacts;
  };
}
