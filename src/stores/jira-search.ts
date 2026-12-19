import { atlassianRequest } from './atlassian-credentials.js';
import type { AtlassianCredentials } from './atlassian-credentials.js';
import type { HttpFetch } from './recording.js';

const SEARCH_PATH = '/rest/api/3/search/jql';

interface SearchPage<Issue> {
  issues?: Issue[];
  nextPageToken?: string;
  isLast?: boolean;
}

/**
 * Runs a search of Jira and follows its `nextPageToken` until the last page. Gives every issue, or
 * the status when Jira does not answer 200 (the caller words it with `refusal`). It rejects when
 * Jira cannot be reached. `onPage` hears how many issues are read so far, and whether that is all.
 */
export async function searchAllOfJira<Issue>(request: {
  fetch: HttpFetch;
  credentials: Extract<AtlassianCredentials, { ok: true }>;
  site: string;
  /** The body of the search, without `maxResults` and `nextPageToken`. */
  body: Record<string, unknown>;
  pageSize: number;
  onPage?: (loaded: number, finished: boolean) => void;
}): Promise<{ issues: Issue[] } | { status: number }> {
  const issues: Issue[] = [];
  let nextPageToken: string | undefined;
  do {
    const { url, headers } = atlassianRequest(request.credentials, request.site, SEARCH_PATH);
    const answer = await request.fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...request.body,
        maxResults: request.pageSize,
        ...(nextPageToken === undefined ? {} : { nextPageToken }),
      }),
    });
    if (answer.status !== 200) return { status: answer.status };
    const page = (await answer.json()) as SearchPage<Issue>;
    issues.push(...(page.issues ?? []));
    nextPageToken = page.isLast === false ? page.nextPageToken : undefined;
    request.onPage?.(issues.length, nextPageToken === undefined);
  } while (nextPageToken !== undefined);
  return { issues };
}
