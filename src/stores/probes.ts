import type { ProjectConfiguration } from '../conventions/index.js';
import { atlassianCredentials, atlassianRequest } from './atlassian-credentials.js';
import { tokenFromEnvironment } from './code-store.js';
import type { HttpFetch } from './recording.js';

/**
 * A cheap way to ask a system "has anything changed since I read it?". A probe never holds what
 * a system answered beyond its marker, and a marker holds no credential.
 */
export interface Probe {
  /** What to remember of the system now. */
  mark: (configuration: ProjectConfiguration) => Promise<unknown>;
  /** Whether the system changed since the marker was taken. Throws when it cannot tell: the caller then reads everything. */
  changed: (configuration: ProjectConfiguration, marker: unknown) => Promise<boolean>;
}

/** What the probes need from the machine they run on. */
export interface ProbeOptions {
  fetch: HttpFetch;
  environment: Record<string, string | undefined>;
  git: (args: string[]) => Promise<string>;
  loginToken: () => Promise<string | undefined>;
  now?: () => number;
  remote?: string;
}

const ONE_MINUTE = 60_000;
const ONE_DAY = 86_400_000;

/** The probes of the stores of v1, by `store:kind`. */
export function defaultProbes(options: ProbeOptions): Record<string, Probe> {
  return {
    'tracker:jira': jiraProbe(options),
    'spec-store:confluence': confluenceProbe(options),
    'code:github': githubProbe(options),
  };
}

type Credentials = Extract<ReturnType<typeof atlassianCredentials>, { ok: true }>;

function credentialsOf(options: ProbeOptions): Credentials {
  const credentials = atlassianCredentials(options.environment);
  if (!credentials.ok) throw new Error('No Atlassian credential.');
  return credentials;
}

/**
 * The time the newest issue of the project was updated, as Jira writes it. With `since`, only
 * issues updated at that time or later are asked for: Jira writes the time in the time zone of
 * the account, and reads the time of a search in the same one.
 */
async function newestJiraUpdate(
  options: ProbeOptions,
  site: string,
  project: string,
  since?: string,
  only?: string,
): Promise<string> {
  const { url, headers } = atlassianRequest(credentialsOf(options), site, '/rest/api/3/search/jql');
  const answer = await options.fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jql: `project = "${project}"${only === undefined ? '' : ` AND ${only}`}${since === undefined ? '' : ` AND updated >= "${since.slice(0, 16).replace('T', ' ')}"`} ORDER BY updated DESC`,
      fields: ['updated'],
      maxResults: 1,
    }),
  });
  if (answer.status !== 200) throw new Error(`Jira answered ${answer.status}.`);
  const found = (await answer.json()) as { issues?: { fields?: { updated?: string } }[] };
  return found.issues?.[0]?.fields?.updated ?? '';
}

function jiraProbe(options: ProbeOptions, only?: string): Probe {
  const project = (configuration: ProjectConfiguration) => {
    const { tracker } = configuration;
    if (tracker?.kind !== 'jira') throw new Error('Not a Jira Tracker.');
    return tracker;
  };
  return {
    mark: (configuration) => {
      const { site, project: key } = project(configuration);
      return newestJiraUpdate(options, site, key, undefined, only);
    },
    changed: async (configuration, marker) => {
      const { site, project: key } = project(configuration);
      if (typeof marker !== 'string' || marker === '') throw new Error('No marker.');
      return (await newestJiraUpdate(options, site, key, marker, only)) !== marker;
    },
  };
}

/** The `when` of the newest version among the Spec pages and the Requirements page of the space. */
async function newestPageChange(
  options: ProbeOptions,
  configuration: ProjectConfiguration,
  since?: string,
): Promise<string> {
  const { specStore } = configuration;
  if (specStore?.kind !== 'confluence') throw new Error('Not a Confluence Spec store.');
  const day =
    since === undefined
      ? undefined
      : new Date(Date.parse(since) - ONE_DAY).toISOString().slice(0, 10);
  const pages = [
    `parent = ${specStore.parentPage}`,
    ...(specStore.requirementsPage === undefined ? [] : [`id = ${specStore.requirementsPage}`]),
  ];
  // Confluence reads the day of a search in the time zone of the account: a day earlier covers any zone.
  const cql = `(${pages.join(' OR ')})${day === undefined ? '' : ` AND lastmodified >= "${day}"`} order by lastmodified desc`;
  const { url, headers } = atlassianRequest(
    credentialsOf(options),
    specStore.site,
    `/wiki/rest/api/content/search?cql=${encodeURIComponent(cql)}&expand=version&limit=1`,
  );
  const answer = await options.fetch(url.replace('/ex/jira/', '/ex/confluence/'), {
    method: 'GET',
    headers,
  });
  if (answer.status !== 200) throw new Error(`Confluence answered ${answer.status}.`);
  const found = (await answer.json()) as { results?: { version?: { when?: string } }[] };
  return found.results?.[0]?.version?.when ?? '';
}

interface ConfluenceMarker {
  pages: string;
  /** The newest update of the Jira project whose Epics carry the approvals, when the approvals are read from it. */
  epics?: string;
}

function confluenceProbe(options: ProbeOptions): Probe {
  const approvalsFrom = (configuration: ProjectConfiguration) =>
    configuration.tracker?.kind === 'jira' && configuration.tracker.epicStatuses !== undefined
      ? configuration.tracker
      : undefined;
  // The approvals are read from the Epics only: an update of a Story does not touch them.
  const jira = jiraProbe(options, 'issuetype = Epic');
  return {
    mark: async (configuration): Promise<ConfluenceMarker> => ({
      pages: await newestPageChange(options, configuration),
      ...(approvalsFrom(configuration) === undefined
        ? {}
        : { epics: (await jira.mark(configuration)) as string }),
    }),
    changed: async (configuration, marker) => {
      const known = marker as ConfluenceMarker | undefined;
      if (typeof known?.pages !== 'string' || known.pages === '') throw new Error('No marker.');
      if ((await newestPageChange(options, configuration, known.pages)) !== known.pages)
        return true;
      return approvalsFrom(configuration) !== undefined && known.epics !== undefined
        ? await jira.changed(configuration, known.epics)
        : false;
    },
  };
}

interface GithubMarker {
  /** The references of the remote branches in the local clone. */
  refs: string;
  /** The `ETag` GitHub gave the list of open pull requests. */
  etag: string | null;
}

function githubProbe(options: ProbeOptions): Probe {
  const now = options.now ?? (() => Date.now());
  const remote = options.remote ?? 'origin';
  let lastFetch: number | undefined;
  const refsNow = async (): Promise<string> => {
    if (lastFetch === undefined || now() - lastFetch >= ONE_MINUTE) {
      lastFetch = now();
      try {
        await options.git(['fetch', '--prune', '--no-tags', '--no-recurse-submodules', remote]);
      } catch {
        // No network: what the last fetch left is looked at.
      }
    }
    return options.git([
      'for-each-ref',
      '--format=%(objectname) %(refname)',
      `refs/remotes/${remote}`,
    ]);
  };
  const ask = async (configuration: ProjectConfiguration, etag?: string) => {
    const { code } = configuration;
    if (code?.gitHost !== 'github') throw new Error('Not a GitHub repository.');
    const token = (await options.loginToken()) ?? tokenFromEnvironment(options.environment);
    if (token === undefined) throw new Error('No GitHub credential.');
    return options.fetch(
      `https://api.github.com/repos/${code.repository}/pulls?state=open&per_page=100&sort=updated&direction=desc`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(etag === undefined ? {} : { 'If-None-Match': etag }),
        },
      },
    );
  };
  return {
    mark: async (configuration): Promise<GithubMarker> => {
      const refs = await refsNow();
      const answer = await ask(configuration);
      if (answer.status !== 200) throw new Error(`GitHub answered ${answer.status}.`);
      return { refs, etag: answer.headers?.get('etag') ?? null };
    },
    changed: async (configuration, marker) => {
      const known = marker as GithubMarker | undefined;
      if (typeof known?.refs !== 'string' || known.etag === null || known.etag === undefined) {
        throw new Error('No marker.');
      }
      if ((await refsNow()) !== known.refs) return true;
      // A conditional request: GitHub answers 304 when the list is the same, which costs nothing of the limit.
      const answer = await ask(configuration, known.etag);
      if (answer.status === 304) return false;
      if (answer.status === 200) return true;
      throw new Error(`GitHub answered ${answer.status}.`);
    },
  };
}
