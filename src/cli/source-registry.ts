import type { ProjectConfiguration } from '../conventions/index.js';
import type { FailureReason, Sources, UnreadableSource } from '../core/index.js';

/** The stores of a Project whose kind the Project configuration names. */
export type StoreName = 'tracker' | 'spec-store' | 'code';

/**
 * What a source gives for its store: the facts it read, or why it cannot read them, in words that
 * say what to do, such as a credential that is missing. The reason never holds a password or a token.
 */
export type StoreReading =
  | {
      facts: Partial<Omit<Sources, 'unreadable'>>;
      /** Sources of this store that could not be read while the rest was, such as the approvals when Jira refuses. */
      unreadable?: UnreadableSource[];
      /** When the facts were last known to be current, as ISO 8601 in UTC. Set by a source that keeps a cache. */
      lastRead?: string;
    }
  | { unavailable: string; failure?: FailureReason };

/** Reads one kind of store, as the Project configuration describes it. The feature `stores` provides them. */
export type StoreSource = (configuration: ProjectConfiguration) => StoreReading;

/**
 * A source that has to wait for its system, such as one that asks over the network. The command
 * line runs it with `runAsync`, which waits for the reading before it works out the status.
 */
export type AsyncStoreSource = (configuration: ProjectConfiguration) => Promise<StoreReading>;

/** The sources the tool can read from, by store and by kind of store, such as `tracker` and `jira`. */
export interface SourceRegistry {
  /** Registers the source for a kind of store. A source registered later for the same kind replaces it. */
  register: (store: StoreName, kind: string, source: StoreSource) => void;
  find: (store: StoreName, kind: string) => StoreSource | undefined;
  /** Registers the source that waits for its system. `runAsync` reads it; `run` does not. */
  registerAsync: (store: StoreName, kind: string, source: AsyncStoreSource) => void;
  findAsync: (store: StoreName, kind: string) => AsyncStoreSource | undefined;
}

export function createSourceRegistry(): SourceRegistry {
  const sources = new Map<string, StoreSource>();
  const asyncSources = new Map<string, AsyncStoreSource>();
  const keyOf = (store: StoreName, kind: string): string => `${store}:${kind}`;
  return {
    register: (store, kind, source) => void sources.set(keyOf(store, kind), source),
    find: (store, kind) => sources.get(keyOf(store, kind)),
    registerAsync: (store, kind, source) => void asyncSources.set(keyOf(store, kind), source),
    findAsync: (store, kind) => asyncSources.get(keyOf(store, kind)),
  };
}
