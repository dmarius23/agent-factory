import { parseProjectConfiguration } from '../conventions/index.js';
import type {
  ConfigurationFile,
  ConfigurationProblem,
  ProjectConfiguration,
  ProjectConfigurationFiles,
} from '../conventions/index.js';
import type { SourceName, Sources, UnreadableSource } from '../core/index.js';
import { createSourceRegistry } from './source-registry.js';
import type {
  Limited,
  SourceRegistry,
  StoreName,
  StoreReading,
  StoreSource,
} from './source-registry.js';

/** What the tool needs from the machine it runs on. The `bin` supplies the real one. */
export interface Environment {
  /** The text of a file of the repository, by its path from the root, or nothing when there is none. */
  readFile?: (path: string) => string | undefined;
  /** The sources to read the stores with. Without it, none is registered. */
  sources?: SourceRegistry;
}

export type ProjectRead =
  | {
      ok: true;
      configuration: ProjectConfiguration;
      sources: Sources;
      warnings: string[];
      /** The problems of the Project configuration, all of them warnings here. */
      configurationProblems: ConfigurationProblem[];
      /** When each store was last read, and how old its data is when it is limited. Only what a source that keeps a cache says. */
      freshness?: StoreFreshness[];
    }
  | {
      ok: false;
      lines: string[];
      /** Set when the Project configuration has errors: what `check` lists instead of the lines. */
      configurationProblems?: ConfigurationProblem[];
      /** Set when a file of the Project configuration is missing: the project was not set up. */
      notSetUp?: true;
      /** Set when the Project configuration is valid but this version has no source for some of its stores. */
      missingSources?: MissingSource[];
    };

/** When the facts of a store were last read, and whether its system limits requests so that they are served old. */
export interface StoreFreshness {
  store: StoreName;
  lastRead?: string;
  limited?: Limited;
}

/** A store of the Project configuration that this version of agent-factory has no source for. */
export interface MissingSource {
  store: StoreName;
  kind: string;
  /** The store as a sentence names it, with its kind: `the Tracker "jira"`. */
  named: string;
}

const FILES: readonly { file: ConfigurationFile; key: keyof ProjectConfigurationFiles }[] = [
  { file: 'docs/agents/issue-tracker.md', key: 'issueTracker' },
  { file: 'docs/agents/triage-labels.md', key: 'triageLabels' },
  { file: 'docs/agents/agent-factory.md', key: 'agentFactory' },
];

/** The texts of the files of the Project configuration, with the drift file when the project has one. */
function filesOf(
  texts: readonly (string | undefined)[],
  environment: Environment,
): ProjectConfigurationFiles {
  const files = Object.fromEntries(
    FILES.map(({ key }, index) => [key, texts[index] ?? '']),
  ) as unknown as ProjectConfigurationFiles;
  const drift = environment.readFile?.('docs/agents/drift.md');
  return drift === undefined ? files : { ...files, drift };
}

/** The Project configuration of the repository, as far as it could be read. Nothing when a file of it is missing. */
export function configurationOf(environment: Environment): ProjectConfiguration | undefined {
  const texts = FILES.map(({ file }) => environment.readFile?.(file));
  if (texts.some((text) => text === undefined)) return undefined;
  const files = filesOf(texts, environment);
  return parseProjectConfiguration(files).configuration;
}

const TRY_THE_SAMPLE = 'Try the tool on the sample project: agent-factory status --sample';

export const STORE_NAMES: Record<StoreName, string> = {
  tracker: 'the Tracker',
  'spec-store': 'the Spec store',
  code: 'the code',
};

/** The sources of `core` that one store provides the facts of. */
export const SOURCES_OF_STORE: Record<StoreName, readonly SourceName[]> = {
  tracker: ['tracker'],
  'spec-store': ['spec-store', 'approvals'],
  code: ['code'],
};

/**
 * Reads the Project configuration of the repository the tool runs in, then the facts of its
 * stores. Gives the lines to print when it cannot: they say what is wrong and what to do.
 */
export function readProject(environment: Environment): ProjectRead {
  const texts = FILES.map(({ file }) => environment.readFile?.(file));
  const missing = FILES.filter((_, index) => texts[index] === undefined).map(({ file }) => file);
  if (missing.length > 0) {
    return {
      ok: false,
      lines: [
        `There is no Project configuration here: ${listed(missing)} ${missing.length === 1 ? 'is' : 'are'} missing.`,
        `Run /setup-agent-factory in the repository to write it, or try the tool on the sample project: agent-factory status --sample`,
      ],
      notSetUp: true,
    };
  }
  const files = filesOf(texts, environment);
  const { configuration, problems } = parseProjectConfiguration(files);
  const errors = problems.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    return {
      ok: false,
      lines: [
        ...errors.map(({ message }) => `Error: ${message}`),
        'Fix the Project configuration and run the tool again.',
      ],
      configurationProblems: problems,
    };
  }
  const warnings = problems.map(({ message }) => `Warning: ${message}`);
  const { tracker, specStore, code } = configuration;
  if (tracker === undefined || specStore === undefined || code === undefined) {
    return { ok: false, lines: ['The Project configuration is incomplete.'] };
  }
  const registry = environment.sources ?? createSourceRegistry();
  const stores = [
    { store: 'tracker', kind: tracker.kind },
    { store: 'spec-store', kind: specStore.kind },
    { store: 'code', kind: code.gitHost },
  ] as const;
  const found = stores.map((entry) => ({
    ...entry,
    source: registry.find(entry.store, entry.kind),
  }));
  const without = found.filter(({ source }) => source === undefined);
  if (without.length > 0) {
    const missingSources = without.map(({ store, kind }) => ({
      store,
      kind,
      named: `${STORE_NAMES[store]} "${kind}"`,
    }));
    return {
      ok: false,
      lines: [
        `This version of agent-factory has no source for ${listed(missingSources.map(({ named }) => named))}.`,
        TRY_THE_SAMPLE,
      ],
      configurationProblems: problems,
      missingSources,
    };
  }
  const facts: Partial<Omit<Sources, 'unreadable'>> = {};
  const unreadable: UnreadableSource[] = [];
  const failedLines: string[] = [];
  const freshness: StoreFreshness[] = [];
  for (const { store, source } of found) {
    const reading = readSource(source, configuration);
    if ('unavailable' in reading) {
      failedLines.push(
        `${capitalised(STORE_NAMES[store])} could not be read: ${reading.unavailable}`,
      );
      // The approvals are kept in the Spec store.
      for (const name of SOURCES_OF_STORE[store]) {
        unreadable.push({
          source: name,
          reason: reading.unavailable,
          ...(reading.failure ? { failure: reading.failure } : {}),
        });
      }
    } else {
      Object.assign(facts, reading.facts);
      unreadable.push(...(reading.unreadable ?? []));
      if (reading.lastRead !== undefined || reading.limited !== undefined) {
        freshness.push({
          store,
          ...(reading.lastRead === undefined ? {} : { lastRead: reading.lastRead }),
          ...(reading.limited === undefined ? {} : { limited: reading.limited }),
        });
      }
    }
  }
  // The snapshot is built from the sources that can be read: the tool stops only when none can.
  if (failedLines.length === found.length) return { ok: false, lines: failedLines };
  return {
    ok: true,
    configuration,
    sources: {
      tracker: { features: [], tickets: [], questions: [] },
      specStore: { specs: [] },
      code: { unmergedBranches: [], commits: [], openPullRequests: [] },
      approvals: { features: [] },
      ...facts,
      ...(unreadable.length === 0 ? {} : { unreadable }),
    },
    warnings,
    configurationProblems: problems,
    freshness,
  };
}

/** What a source gives. A source that throws gives its kind of error and nothing of what it said, which might hold a secret. */
function readSource(
  source: StoreSource | undefined,
  configuration: ProjectConfiguration,
): StoreReading {
  try {
    return source?.(configuration) ?? { facts: {} };
  } catch (thrown) {
    const kind = thrown instanceof Error ? thrown.name : 'error';
    return {
      unavailable: `its source failed unexpectedly (${kind}). Run the tool again, and report it if it happens again.`,
    };
  }
}

/** `a`, `a and b`, `a, b and c`. */
function listed(words: readonly string[]): string {
  return words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
