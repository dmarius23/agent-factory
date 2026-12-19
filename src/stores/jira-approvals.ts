import { parseArtifact } from '../conventions/index.js';
import type { EpicStatusNames } from '../conventions/index.js';
import type {
  ApprovalFacts,
  BreakdownApprovalFacts,
  FeatureApprovalFacts,
  PersonFacts,
  SpecApprovalFacts,
} from '../core/index.js';
import { atlassianRequest } from './atlassian-credentials.js';
import type { AtlassianCredentials } from './atlassian-credentials.js';
import { whyJiraRefused } from './jira-store.js';
import type { HttpFetch } from './recording.js';
import { linesOfRichText } from './rich-text.js';

/** A version of a Spec page: its number and when it was made. */
export interface PageVersion {
  number: number;
  /** ISO 8601, as Confluence gives it. */
  createdAt: string;
}

/** What the approvals of the Epics of a Jira project are read from. */
export interface JiraApprovalsInput {
  fetch: HttpFetch;
  credentials: Extract<AtlassianCredentials, { ok: true }>;
  site: string;
  project: string;
  /** The names of the Epic statuses that carry the approvals. */
  statuses: EpicStatusNames;
  /** How many Epics one page of the search holds. */
  pageSize: number;
  /** The ID of the Spec page of each Feature, by its short name. */
  specPages: ReadonlyMap<string, string>;
  /** The versions of a Spec page. */
  versionsOf: (pageId: string) => Promise<PageVersion[]>;
}

interface Person {
  accountId?: string;
  displayName?: string;
}

interface History {
  author?: Person;
  created?: string;
  items?: { field?: string; toString?: string }[];
}

interface Epic {
  key: string;
  fields: { description?: unknown };
  changelog?: { histories?: History[] };
}

interface SearchPage {
  issues?: Epic[];
  nextPageToken?: string;
  isLast?: boolean;
}

/** A move of an Epic into a status: who made it and when. */
interface Move {
  by: PersonFacts;
  at: string;
  time: number;
}

const SEARCH_PATH = '/rest/api/3/search/jql';

/**
 * The approvals of the Features of a Jira project, read from the history of their Epics: who
 * moved an Epic into the statuses that carry the approvals, and when. A Spec approval carries the
 * version of the Spec page that was current at that moment. Gives the reason instead when Jira
 * cannot be read.
 */
export async function approvalsFromJira(
  input: JiraApprovalsInput,
): Promise<{ approvals: ApprovalFacts } | { unavailable: string }> {
  const epics: Epic[] = [];
  try {
    let nextPageToken: string | undefined;
    do {
      const { url, headers } = atlassianRequest(input.credentials, input.site, SEARCH_PATH);
      const answer = await input.fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jql: `project = "${input.project}" AND issuetype = Epic ORDER BY key ASC`,
          fields: ['description', 'status'],
          expand: 'changelog',
          maxResults: input.pageSize,
          ...(nextPageToken === undefined ? {} : { nextPageToken }),
        }),
      });
      if (answer.status !== 200) {
        return { unavailable: whyJiraRefused(answer.status, input.site, input.project) };
      }
      const page = (await answer.json()) as SearchPage;
      epics.push(...(page.issues ?? []));
      nextPageToken = page.isLast === false ? page.nextPageToken : undefined;
    } while (nextPageToken !== undefined);
  } catch {
    return {
      unavailable: `Jira could not be reached at ${input.site}. Check the network and the "site" under "tracker" in docs/agents/issue-tracker.md.`,
    };
  }

  const features: FeatureApprovalFacts[] = [];
  for (const epic of epics) {
    const feature = parseArtifact(
      linesOfRichText(epic.fields.description),
      'feature-record',
    ).ids.find(({ kind }) => kind === 'feature')?.id;
    if (feature === undefined) continue;
    const link = `https://${input.site}/browse/${epic.key}`;
    const moves = movesOf(epic);
    const into = (status: string): Move[] => moves.get(status) ?? [];
    const submitted = into(input.statuses.specAwaitingApproval).at(-1);
    const pageId = input.specPages.get(feature);
    const versions = pageId === undefined ? [] : await input.versionsOf(pageId);
    const specApprovals = into(input.statuses.specApproved).flatMap(
      ({ by, at, time }): SpecApprovalFacts[] => {
        const version = versionAt(versions, time);
        return version === undefined ? [] : [{ by, at, version: String(version), link }];
      },
    );
    const breakdownApprovals = into(input.statuses.breakdownApproved).map(
      ({ by, at }): BreakdownApprovalFacts => ({ by, at, link }),
    );
    if (submitted === undefined && specApprovals.length === 0 && breakdownApprovals.length === 0) {
      continue;
    }
    features.push({
      feature,
      ...(submitted === undefined ? {} : { specSubmitted: { at: submitted.at, link } }),
      specApprovals,
      breakdownApprovals,
    });
  }
  return { approvals: { features } };
}

/** The moves of an Epic into each status, oldest first. */
function movesOf(epic: Epic): Map<string, Move[]> {
  const moves = new Map<string, Move[]>();
  for (const history of epic.changelog?.histories ?? []) {
    const time = Date.parse(utc(history.created));
    if (Number.isNaN(time)) continue;
    for (const item of history.items ?? []) {
      if (item.field !== 'status' || item.toString === undefined) continue;
      const by: PersonFacts = {
        name: history.author?.displayName ?? history.author?.accountId ?? 'unknown',
        account: history.author?.accountId ?? 'unknown',
      };
      const list = moves.get(item.toString) ?? [];
      list.push({ by, at: isoOf(time), time });
      moves.set(item.toString, list);
    }
  }
  for (const list of moves.values()) list.sort((a, b) => a.time - b.time);
  return moves;
}

/** The number of the newest version that was made at that time or before it. */
function versionAt(versions: readonly PageVersion[], time: number): number | undefined {
  const numbers = versions
    .filter(({ createdAt }) => Date.parse(createdAt) <= time)
    .map(({ number }) => number);
  return numbers.length === 0 ? undefined : Math.max(...numbers);
}

/** A time of Jira, such as `2026-12-06T14:00:12.345+0100`, as ISO 8601 with a colon in the offset. */
function utc(time: string | undefined): string {
  return (time ?? '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
}

function isoOf(time: number): string {
  return new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
