import type { ProjectConfiguration } from '../conventions/index.js';
import type { Sources } from '../core/index.js';

/** The stores of a Project whose kind the Project configuration names. */
export type StoreName = 'tracker' | 'spec-store' | 'code';

/**
 * What a source gives for its store: the facts it read, or why it cannot read them, in words that
 * say what to do, such as a credential that is missing. The reason never holds a password or a token.
 */
export type StoreReading =
  | { facts: Partial<Omit<Sources, 'unreadable'>> }
  | { unavailable: string };

/** Reads one kind of store, as the Project configuration describes it. The feature `stores` provides them. */
export type StoreSource = (configuration: ProjectConfiguration) => StoreReading;

/** The sources the tool can read from, by store and by kind of store, such as `tracker` and `jira`. */
export interface SourceRegistry {
  /** Registers the source for a kind of store. A source registered later for the same kind replaces it. */
  register: (store: StoreName, kind: string, source: StoreSource) => void;
  find: (store: StoreName, kind: string) => StoreSource | undefined;
}

export function createSourceRegistry(): SourceRegistry {
  const sources = new Map<string, StoreSource>();
  const keyOf = (store: StoreName, kind: string): string => `${store}:${kind}`;
  return {
    register: (store, kind, source) => void sources.set(keyOf(store, kind), source),
    find: (store, kind) => sources.get(keyOf(store, kind)),
  };
}
