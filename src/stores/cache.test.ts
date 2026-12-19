import { describe, expect, it } from 'vitest';
import { createStoreCache } from './cache.js';
import type { CacheEntry, CacheFile } from './cache.js';

/** A cache file that lives in memory. */
function memoryFile(text?: string): CacheFile & { text: () => string | undefined } {
  let held = text;
  return { read: () => held, write: (written) => void (held = written), text: () => held };
}

const entry: CacheEntry = {
  marker: '2026-12-19T12:19:35.492+0100',
  facts: { tracker: { features: [], tickets: [], questions: [] } },
  lastRead: '2026-12-19T11:20:00Z',
};

describe('the cache of what was read', () => {
  it('gives back an entry that was set, also to a cache that reads the same file later', () => {
    const file = memoryFile();
    createStoreCache(file, '1.0.0').set('tracker:jira', entry);

    expect(createStoreCache(file, '1.0.0').get('tracker:jira')).toEqual(entry);
  });

  it('gives nothing for a source that was never read', () => {
    expect(createStoreCache(memoryFile(), '1.0.0').get('tracker:jira')).toBeUndefined();
  });

  it('throws away a cache written by another version of the tool', () => {
    const file = memoryFile();
    createStoreCache(file, '1.0.0').set('tracker:jira', entry);

    expect(createStoreCache(file, '1.1.0').get('tracker:jira')).toBeUndefined();
  });

  it('keeps the other entries when one is set again', () => {
    const file = memoryFile();
    const cache = createStoreCache(file, '1.0.0');
    cache.set('tracker:jira', entry);
    cache.set('code:github', { ...entry, lastRead: '2026-12-19T11:21:00Z' });

    expect(cache.get('tracker:jira')?.lastRead).toBe('2026-12-19T11:20:00Z');
    expect(cache.get('code:github')?.lastRead).toBe('2026-12-19T11:21:00Z');
  });

  it.each([
    { name: 'a file that is not JSON', text: 'not json {' },
    { name: 'JSON of another shape', text: '["a"]' },
    { name: 'a file that is empty', text: '' },
  ])('loses nothing when the cache is $name: it is read as empty', ({ text }) => {
    expect(createStoreCache(memoryFile(text), '1.0.0').get('tracker:jira')).toBeUndefined();
  });

  it('starts again after the cache was deleted', () => {
    const file = memoryFile();
    createStoreCache(file, '1.0.0').set('tracker:jira', entry);
    file.write('');

    const cache = createStoreCache(file, '1.0.0');
    cache.set('tracker:jira', entry);

    expect(cache.get('tracker:jira')).toEqual(entry);
  });
});
