import type { CommitFacts, Sources } from '../core/index.js';

/**
 * The cache of what was read: it only saves time. It holds the facts of each source, when they
 * were read and what is needed to ask "has this changed?", and nothing else. It never holds a
 * credential, because nothing else is ever handed to it. Deleting it loses nothing.
 */

/** Where the cache is kept: one text, such as a file in the git-ignored folder `.agent-factory/`. */
export interface CacheFile {
  /** The text that was written, or nothing when there is none. */
  read: () => string | undefined;
  write: (text: string) => void;
}

/** What was last read from one source. */
export interface CacheEntry {
  /** What a probe needs to ask whether the system changed since: a time, a tag of the system. */
  marker: unknown;
  facts: Partial<Omit<Sources, 'unreadable'>>;
  /** When the facts were last known to be current, as ISO 8601 in UTC. */
  lastRead: string;
}

export interface StoreCache {
  get: (key: string) => CacheEntry | undefined;
  set: (key: string, entry: CacheEntry) => void;
}

interface Held {
  version: string;
  entries: Record<string, CacheEntry>;
}

/**
 * A cache in the file. A file that is missing, that cannot be read, or that another version of
 * the tool wrote is thrown away: the cache then starts empty, and the next entry replaces it.
 */
export function createStoreCache(file: CacheFile, version: string): StoreCache {
  const held = (): Held => {
    try {
      const parsed = JSON.parse(file.read() ?? '') as Partial<Held> | null;
      if (
        parsed?.version === version &&
        typeof parsed.entries === 'object' &&
        parsed.entries !== null &&
        !Array.isArray(parsed.entries)
      ) {
        return { version, entries: parsed.entries };
      }
    } catch {
      // Not JSON: thrown away.
    }
    return { version, entries: {} };
  };
  return {
    get: (key) => held().entries[key],
    set: (key, entry) => {
      const now = held();
      now.entries[key] = entry;
      try {
        file.write(JSON.stringify(now));
      } catch {
        // The cache only saves time: a folder that cannot be written is not an error.
      }
    },
  };
}

/** The facts of the commits of one repository, one by one: a commit never changes, so it is read once. */
export interface CommitCache {
  get: (repository: string, id: string) => CommitFacts | undefined;
  set: (repository: string, id: string, facts: CommitFacts) => void;
}

/** The commit cache of a repository, kept in the store cache under keys of its own. */
export function commitCacheOf(cache: StoreCache): CommitCache {
  const keyOf = (repository: string, id: string): string => `commit:${repository}:${id}`;
  return {
    get: (repository, id) => cache.get(keyOf(repository, id))?.facts.code?.commits[0],
    set: (repository, id, facts) =>
      cache.set(keyOf(repository, id), {
        marker: null,
        facts: { code: { unmergedBranches: [], commits: [facts], openPullRequests: [] } },
        lastRead: '1970-01-01T00:00:00Z',
      }),
  };
}
