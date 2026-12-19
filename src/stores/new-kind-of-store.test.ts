import { describe, expect, it } from 'vitest';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { buildProjectSnapshot } from '../core/index.js';
import type { Sources } from '../core/index.js';
import { createStoreCache } from './cache.js';
import { createCachedStores } from './cached-stores.js';

/**
 * A system that this version knows nothing of: Features, Tickets and Questions kept in one list.
 * Its store is written and registered here, in the test, under the new kind "plain-list". Nothing
 * of `core` is imported but what every store imports: the shape of the facts and the builder.
 */
const PLAIN_LIST = [
  { feature: 'wishlist', title: 'Wish list', tickets: ['Add a product to the wish list'] },
  { feature: 'gifts', title: 'Gift cards', tickets: [] },
];

const configuration = {
  // The kind is the new one: the Project configuration of a project that chose this system.
  tracker: { kind: 'plain-list' },
  specStore: { kind: 'repository-files', folder: 'docs/specs' },
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
} as unknown as ProjectConfiguration;

function load() {
  const registry = createSourceRegistry();
  registry.registerAsync('tracker', 'plain-list', async () => ({
    facts: {
      tracker: {
        features: PLAIN_LIST.map(({ feature, title }) => ({
          record: `Feature: ${feature}`,
          title,
          dropped: false,
          link: `https://lists.example.com/${feature}`,
        })),
        tickets: PLAIN_LIST.flatMap(({ feature, tickets }) =>
          tickets.map((title, index) => ({
            text: `${feature}.T${index + 1}\n\nTraces to: ${feature}/S1`,
            title,
            status: 'needs-triage',
            blockedBy: [],
            link: `https://lists.example.com/${feature}/${index + 1}`,
          })),
        ),
        questions: [],
      },
    },
  }));
  const stores = createCachedStores({
    registry,
    cache: createStoreCache({ read: () => undefined, write: () => undefined }, '0'),
    probes: {},
  });
  return stores.loadAll(configuration);
}

describe('a store of a new kind', () => {
  it('is chosen by the kind that the Project configuration names, and its facts are the ones that core asks for', async () => {
    const { facts, unreadable } = await load();

    expect(unreadable.map(({ source }) => source)).not.toContain('tracker');
    expect(facts.tracker?.features.map(({ title }) => title)).toEqual(['Wish list', 'Gift cards']);
  });

  it('gives core a project snapshot in which its Features have a Feature status, without any change to core', async () => {
    const { facts } = await load();
    const sources: Sources = {
      tracker: { features: [], tickets: [], questions: [] },
      specStore: { specs: [] },
      code: { unmergedBranches: [], commits: [], openPullRequests: [] },
      approvals: { features: [] },
      ...facts,
    };

    const snapshot = buildProjectSnapshot({
      configuration,
      sources,
      now: new Date('2026-12-19T10:00:00Z'),
    });

    expect(snapshot.features.map(({ name, status }) => ({ name, status }))).toEqual([
      { name: 'wishlist', status: 'spec-in-progress' },
      { name: 'gifts', status: 'spec-in-progress' },
    ]);
    expect(snapshot.features[0]?.tickets.map(({ id }) => id)).toEqual(['wishlist.T1']);
  });
});
