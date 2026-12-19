import { createHash } from 'node:crypto';
import { DEFAULT_REFRESH_INTERVAL_SECONDS } from '../../conventions/index.js';
import type { ConfigurationProblem, ProjectConfiguration } from '../../conventions/index.js';
import type { FailureReason, ProjectSnapshot, SourceName } from '../../core/index.js';
import type { FeedEntry } from './feed.js';
import { snapshotWithDrift } from '../../cli/drift-view.js';
import { SOURCES_OF_STORE } from '../../cli/read-project.js';
import type { ProjectRead } from '../../cli/read-project.js';
import type { StoreName } from '../../cli/source-registry.js';

/** The skill that sets a project up, which the page names when the project has not been set up. */
export const SETUP_SKILL = '/setup-agent-factory';

/** Whether one source was read, and when. The page shows it on every view. */
export interface SourceStatus {
  source: SourceName;
  /** The system it reads, as a person names it: `Jira`, `GitHub`, `the files of the repository`. */
  system: string;
  /** `limited`: its system limits requests, so the facts come from the cache. `unreadable`: it could not be read. */
  state: 'read' | 'limited' | 'unreadable';
  /** When it was last read, as ISO 8601 in UTC. Left out for a source that could not be read. */
  lastRead?: string;
  /** For a source that could not be read: what is wrong and what to do, never a secret. */
  reason?: string;
  failure?: FailureReason;
  /** For a limited source: how old its facts are, in seconds. */
  ageSeconds?: number;
  /** For a limited source: when its system answers again, when it said so. */
  retryAt?: string;
}

/** What every answer of the Snapshot operation carries. */
interface Common {
  /** The version of the package, which is also the version of the command-line tool. */
  version: string;
  /** Changes when what the page shows changes, and not when only a time changed. */
  mark: string;
  /** When the sources were last read by the local program, as ISO 8601 in UTC. */
  readAt: string;
  /** How often the page asks and the local program refreshes. */
  refreshIntervalSeconds: number;
}

/** What the Snapshot operation answers to the page. */
export type SnapshotAnswer =
  | (Common & {
      ok: true;
      snapshot: ProjectSnapshot;
      driftSetUp: boolean;
      warnings: string[];
      sources: SourceStatus[];
      /**
       * What changed between the snapshots that the local program has seen since it started,
       * newest first. Kept in memory only, so it is empty after a restart. A page that gets none
       * has an empty feed.
       */
      feed?: FeedEntry[];
      /** The Project configuration as read, for the Settings view. It holds no credential: the files never do. */
      configuration: ProjectConfiguration;
      /** What is wrong in the files of the Project configuration, for the Settings view. */
      configurationProblems: ConfigurationProblem[];
    })
  | (Common & {
      ok: false;
      /** What is wrong and what to do about it, as the command-line tool says it. */
      lines: string[];
      /** Set when the project has not been set up: the skill to run. */
      notSetUp?: { skill: string };
    });

/** The answer when the page already has the snapshot with the mark it sent: only what changes with time. */
export interface UnchangedAnswer {
  unchanged: true;
  mark: string;
  readAt: string;
  sources: SourceStatus[];
}

const SYSTEM_OF_TRACKER = {
  jira: 'Jira',
  'github-issues': 'GitHub',
  'local-markdown': 'the files of the repository',
} as const;
const SYSTEM_OF_SPEC_STORE = {
  confluence: 'Confluence',
  'repository-files': 'the files of the repository',
} as const;

function systemOf(
  store: StoreName,
  configuration: ProjectConfiguration | undefined,
  sample: boolean,
): string {
  if (sample) return 'the sample project';
  switch (store) {
    case 'tracker':
      return configuration?.tracker === undefined
        ? 'the Tracker'
        : SYSTEM_OF_TRACKER[configuration.tracker.kind];
    case 'spec-store':
      return configuration?.specStore === undefined
        ? 'the Spec store'
        : SYSTEM_OF_SPEC_STORE[configuration.specStore.kind];
    case 'code':
      return configuration?.code === undefined ? 'the code' : 'GitHub';
  }
}

const STORES: readonly StoreName[] = ['tracker', 'spec-store', 'code'];

/** Whether each source was read, and when, from what `stores` said of each store. */
function sourcesOf(
  projectRead: Extract<ProjectRead, { ok: true }>,
  readAt: string,
  sample: boolean,
): SourceStatus[] {
  return STORES.flatMap((store) =>
    SOURCES_OF_STORE[store].map((source): SourceStatus => {
      const system = systemOf(store, projectRead.configuration, sample);
      const unreadable = projectRead.sources.unreadable?.find((one) => one.source === source);
      if (unreadable !== undefined) {
        return {
          source,
          system,
          state: 'unreadable',
          reason: unreadable.reason,
          ...(unreadable.failure === undefined ? {} : { failure: unreadable.failure }),
        };
      }
      const fresh = projectRead.freshness?.find((one) => one.store === store);
      const lastRead = fresh?.lastRead ?? readAt;
      return fresh?.limited === undefined
        ? { source, system, state: 'read', lastRead }
        : {
            source,
            system,
            state: 'limited',
            lastRead,
            ageSeconds: fresh.limited.ageSeconds,
            ...(fresh.limited.retryAt === undefined ? {} : { retryAt: fresh.limited.retryAt }),
          };
    }),
  );
}

/** A mark that is the same for the same content, and leaves out what changes with every reading. */
function markOf(content: unknown): string {
  const text = JSON.stringify(content, (key, value: unknown) =>
    key === 'lastRead' || key === 'ageSeconds' || key === 'readAt' || key === 'builtAt'
      ? undefined
      : value,
  );
  return createHash('sha256').update(text).digest('base64url').slice(0, 22);
}

/** The Snapshot operation: the current project snapshot, built with `core` from what `stores` read. */
export async function snapshotOperation(options: {
  read: () => Promise<ProjectRead>;
  version: string;
  now: Date;
  /** Whether the project is the sample project, which no system holds. */
  sample?: boolean;
}): Promise<SnapshotAnswer> {
  const { version } = options;
  const readAt = options.now.toISOString();
  const refused = (
    lines: string[],
    extra: { notSetUp?: { skill: string } } = {},
  ): SnapshotAnswer => ({
    ok: false,
    version,
    readAt,
    refreshIntervalSeconds: DEFAULT_REFRESH_INTERVAL_SECONDS,
    mark: markOf({ lines, ...extra }),
    lines,
    ...extra,
  });
  const projectRead = await options.read();
  if (!projectRead.ok) {
    return refused(
      projectRead.lines,
      projectRead.notSetUp ? { notSetUp: { skill: SETUP_SKILL } } : {},
    );
  }
  const built = snapshotWithDrift(projectRead, options.now);
  if ('error' in built) return refused([built.error]);
  const sources = sourcesOf(projectRead, readAt, options.sample ?? false);
  const content = {
    snapshot: built.snapshot,
    driftSetUp: built.drift.setUp,
    warnings: projectRead.warnings,
    sources,
    configuration: projectRead.configuration,
    configurationProblems: projectRead.configurationProblems,
  };
  return {
    ok: true,
    version,
    readAt,
    refreshIntervalSeconds:
      projectRead.configuration.refreshIntervalSeconds ?? DEFAULT_REFRESH_INTERVAL_SECONDS,
    mark: markOf(content),
    ...content,
  };
}
