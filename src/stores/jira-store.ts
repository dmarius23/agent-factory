import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type { PersonFacts, TrackerFacts } from '../core/index.js';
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
  /**
   * The name of the Epic status that the Project configuration gives to a dropped Feature. An Epic
   * in it is returned as a dropped Feature. Without it, no Feature is dropped.
   */
  droppedEpicStatus?: string;
}

const FIELDS = [
  'summary',
  'description',
  'status',
  'issuetype',
  'assignee',
  'parent',
  'labels',
  'issuelinks',
];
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
    status?: { name?: string; statusCategory?: { key?: string } };
    issuetype?: { name?: string };
    assignee?: JiraUser | null;
    parent?: { key?: string };
    labels?: string[];
    issuelinks?: JiraLink[];
  };
}

/** A link of an issue, as that issue sees it: `inwardIssue` is set when the Blocks link reads "is blocked by". */
interface JiraLink {
  type?: { name?: string };
  inwardIssue?: { key?: string };
  outwardIssue?: { key?: string };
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
    return { facts: { tracker: trackerFacts(issues, tracker.site, options.droppedEpicStatus) } };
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
  droppedEpicStatus: string | undefined,
): TrackerFacts {
  const linkOfKey = (key: string): string => `https://${site}/browse/${key}`;
  const linkOf = (issue: JiraIssue): string => linkOfKey(issue.key);
  // Every Epic is handed on as a Feature record: `core` reports the ones without a valid Feature line.
  const epics = issues.filter(({ fields }) => fields.issuetype?.name === 'Epic');
  const featureEpics = new Set(
    epics
      .filter((issue) => FEATURE_LINE.test(linesOfRichText(issue.fields.description)))
      .map(({ key }) => key),
  );
  const underFeature = (issue: JiraIssue): boolean =>
    issue.fields.parent?.key !== undefined && featureEpics.has(issue.fields.parent.key);
  return {
    features: epics.map((issue) => ({
      record: linesOfRichText(issue.fields.description),
      title: issue.fields.summary ?? '',
      ...personOf('owner', issue.fields.assignee),
      dropped: droppedEpicStatus !== undefined && issue.fields.status?.name === droppedEpicStatus,
      link: linkOf(issue),
    })),
    tickets: issues
      .filter(({ fields }) => fields.issuetype?.name === 'Story')
      .filter(underFeature)
      .map((issue) => ({
        text: linesOfRichText(issue.fields.description),
        title: issue.fields.summary ?? '',
        status: issue.fields.status?.name ?? '',
        ...personOf('assignee', issue.fields.assignee),
        blockedBy: blockersOf(issue).map(linkOfKey),
        link: linkOf(issue),
      })),
    questions: issues
      .filter(isQuestion)
      .filter(underFeature)
      .map((issue) => ({
        text: linesOfRichText(issue.fields.description),
        open: issue.fields.status?.statusCategory?.key !== 'done',
        ...personOf('assignee', issue.fields.assignee),
        link: linkOf(issue),
      })),
  };
}

/** A Question issue, or a Task labelled `question`. */
function isQuestion({ fields }: JiraIssue): boolean {
  return (
    fields.issuetype?.name === 'Question' ||
    (fields.issuetype?.name === 'Task' && (fields.labels ?? []).includes('question'))
  );
}

/**
 * The keys of the issues that block this one. Seen from this issue, a Blocks link whose other end
 * is the `inwardIssue` reads "is blocked by"; one whose other end is the `outwardIssue` means this
 * issue blocks that one, which is not a blocker.
 */
function blockersOf(issue: JiraIssue): string[] {
  return (issue.fields.issuelinks ?? []).flatMap((link) =>
    link.type?.name === 'Blocks' && link.inwardIssue?.key !== undefined
      ? [link.inwardIssue.key]
      : [],
  );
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
