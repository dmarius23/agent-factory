import type {
  AsyncStoreSource,
  SourceRegistry,
  StoreName,
  StoreReading,
} from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { SourceName, Sources, UnreadableSource } from '../core/index.js';
import type { StoreCache } from './cache.js';
import type { Probe } from './probes.js';

/** What the cached stores need: the sources to read with, the cache, and the probes that ask each system "has this changed?". */
export interface CachedStoresOptions {
  /** Holds the sources that read a whole store, registered with `registerAsync`. */
  registry: SourceRegistry;
  cache: StoreCache;
  /** The probe of each kind of store, by `store:kind`, such as `tracker:jira`. A store without a probe is read every time. */
  probes: Record<string, Probe>;
  /** The time now in milliseconds. Without it, the clock. */
  now?: () => number;
}

/** The facts of the sources, with the reasons of those that could not be read and when each source was last read. */
export interface Loaded {
  facts: Partial<Omit<Sources, 'unreadable'>>;
  unreadable: UnreadableSource[];
  lastRead: Partial<Record<SourceName, string>>;
}

export interface Refreshed extends Loaded {
  /** Whether any source was read again because its system had changed. */
  changed: boolean;
}

/** The two operations callers get. */
export interface CachedStores {
  /** The facts of the project: from the cache when it holds them, from the systems otherwise. */
  loadAll: (configuration: ProjectConfiguration) => Promise<Loaded>;
  /** Asks each system whether anything changed, reads again what did, and says whether anything did. */
  refresh: (configuration: ProjectConfiguration) => Promise<Refreshed>;
}

/** The sources of `core` that one store provides the facts of. */
const SOURCES_OF_STORE: Record<StoreName, readonly SourceName[]> = {
  tracker: ['tracker'],
  'spec-store': ['spec-store', 'approvals'],
  code: ['code'],
};

const STORES: readonly StoreName[] = ['tracker', 'spec-store', 'code'];

/** The kind of each store that the Project configuration names. */
function kindsOf(configuration: ProjectConfiguration): [StoreName, string][] {
  const kinds: [StoreName, string | undefined][] = [
    ['tracker', configuration.tracker?.kind],
    ['spec-store', configuration.specStore?.kind],
    ['code', configuration.code?.gitHost],
  ];
  return kinds.flatMap(([store, kind]) => (kind === undefined ? [] : [[store, kind]]));
}

/** What a cached reading of a store depends on, so that another address in the Project configuration gets another entry. It holds no credential. */
function scopeOf(store: StoreName, configuration: ProjectConfiguration): string {
  switch (store) {
    case 'tracker':
      return JSON.stringify(configuration.tracker);
    case 'spec-store':
      // The approvals of a Spec in Confluence are read from the Epics of the Tracker.
      return JSON.stringify([configuration.specStore, configuration.tracker]);
    case 'code':
      return JSON.stringify(configuration.code);
  }
}

interface One {
  loadAll: (configuration: ProjectConfiguration) => Promise<StoreReading>;
  refresh: (
    configuration: ProjectConfiguration,
  ) => Promise<{ changed: boolean; reading: StoreReading }>;
}

/** Puts the cache and the probe of one kind of store around the source that reads it whole. */
function cachedOne(
  store: StoreName,
  kind: string,
  source: AsyncStoreSource,
  probe: Probe | undefined,
  options: Pick<CachedStoresOptions, 'cache' | 'now'>,
): One {
  const now = options.now ?? (() => Date.now());
  const time = (): string => new Date(now()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const keyOf = (configuration: ProjectConfiguration): string =>
    `${store}:${kind}:${scopeOf(store, configuration)}`;

  /** Reads the whole store and keeps it. The marker is taken before the reading, so that a change made during it is seen by the next refresh. */
  const readWhole = async (configuration: ProjectConfiguration): Promise<StoreReading> => {
    const marker = await probe?.mark(configuration).catch(() => undefined);
    const reading = await source(configuration);
    if (!('facts' in reading) || probe === undefined) return reading;
    const lastRead = time();
    options.cache.set(keyOf(configuration), { marker, facts: reading.facts, lastRead });
    return { facts: reading.facts, lastRead };
  };

  return {
    loadAll: async (configuration) => {
      const held = options.cache.get(keyOf(configuration));
      return held === undefined || probe === undefined
        ? readWhole(configuration)
        : { facts: held.facts, lastRead: held.lastRead };
    },
    refresh: async (configuration) => {
      const held = options.cache.get(keyOf(configuration));
      if (held === undefined || probe === undefined) {
        return { changed: true, reading: await readWhole(configuration) };
      }
      const changed = await probe.changed(configuration, held.marker).catch(() => true);
      if (changed) return { changed: true, reading: await readWhole(configuration) };
      const lastRead = time();
      options.cache.set(keyOf(configuration), { ...held, lastRead });
      return { changed: false, reading: { facts: held.facts, lastRead } };
    },
  };
}

/** The sources of the kinds the Project configuration names, each with its cache and probe. */
function cachedOnes(
  configuration: ProjectConfiguration,
  options: CachedStoresOptions,
): { store: StoreName; one: One }[] {
  return kindsOf(configuration).flatMap(([store, kind]) => {
    const source = options.registry.findAsync(store, kind);
    return source === undefined
      ? []
      : [
          {
            store,
            one: cachedOne(store, kind, source, options.probes[`${store}:${kind}`], options),
          },
        ];
  });
}

function gather(readings: { store: StoreName; reading: StoreReading }[]): Loaded {
  const loaded: Loaded = { facts: {}, unreadable: [], lastRead: {} };
  for (const { store, reading } of readings) {
    if ('unavailable' in reading) {
      for (const source of SOURCES_OF_STORE[store]) {
        loaded.unreadable.push({ source, reason: reading.unavailable });
      }
      continue;
    }
    Object.assign(loaded.facts, reading.facts);
    if (reading.lastRead !== undefined) {
      for (const source of SOURCES_OF_STORE[store]) loaded.lastRead[source] = reading.lastRead;
    }
  }
  return loaded;
}

/** The two operations over the sources of a registry: load all facts, and refresh. */
export function createCachedStores(options: CachedStoresOptions): CachedStores {
  return {
    loadAll: async (configuration) =>
      gather(
        await Promise.all(
          cachedOnes(configuration, options).map(async ({ store, one }) => ({
            store,
            reading: await one.loadAll(configuration),
          })),
        ),
      ),
    refresh: async (configuration) => {
      const refreshed = await Promise.all(
        cachedOnes(configuration, options).map(async ({ store, one }) => ({
          store,
          ...(await one.refresh(configuration)),
        })),
      );
      return { ...gather(refreshed), changed: refreshed.some(({ changed }) => changed) };
    },
  };
}

/**
 * Replaces the sources of the registry that have a probe by sources that refresh: they ask the
 * system whether anything changed and, if not, answer from the cache. The command line reads
 * its stores through them.
 */
export function cacheSources(
  registry: SourceRegistry,
  options: Omit<CachedStoresOptions, 'registry'>,
): void {
  for (const store of STORES) {
    for (const key of Object.keys(options.probes)) {
      const [probed, kind = ''] = key.split(':');
      if (probed !== store) continue;
      const source = registry.findAsync(store, kind);
      if (source === undefined) continue;
      registry.registerAsync(store, kind, async (configuration) => {
        const { reading } = await cachedOne(
          store,
          kind,
          source,
          options.probes[key],
          options,
        ).refresh(configuration);
        return reading;
      });
    }
  }
}
