import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import {
  checkSourceFacts,
  createLocalMarkdownSource,
  registerLocalMarkdownSource,
  replayFetch,
} from './index.js';
import type { HttpFetch, Recording } from './index.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/shop-sample-github-files.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  tracker: { kind: 'local-markdown', folder: '.scratch' },
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
};
const blob = (path: string) => `https://github.com/acme/shop/blob/main/${path}`;

async function readRecorded(
  options: {
    fetch?: HttpFetch;
    environment?: Record<string, string>;
    loginToken?: string;
    configuration?: ProjectConfiguration;
  } = {},
): Promise<StoreReading> {
  const source = createLocalMarkdownSource({
    fetch: options.fetch ?? replayFetch(recording),
    environment: options.environment ?? { GH_TOKEN: 'ghp-1' },
    loginToken: async () => options.loginToken,
  });
  return source(options.configuration ?? configuration);
}

async function trackerOf(options?: Parameters<typeof readRecorded>[0]) {
  const reading = await readRecorded(options);
  if (!('facts' in reading) || reading.facts.tracker === undefined) {
    throw new Error(`The local markdown store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.tracker;
}

describe('the local markdown store reads Features', () => {
  it('returns one Feature per folder, with the text of its feature file, its title and its link', async () => {
    const { features } = await trackerOf();

    expect(features.map(({ title, link }) => ({ title, link }))).toEqual([
      { title: 'Shopping basket', link: blob('.scratch/basket/feature.md') },
      { title: 'Checkout', link: blob('.scratch/checkout/feature.md') },
      { title: 'Loyalty points', link: blob('.scratch/loyalty/feature.md') },
      { title: 'Invoices and payments', link: blob('.scratch/payments/feature.md') },
      { title: 'Product reviews', link: blob('.scratch/reviews/feature.md') },
      { title: 'Product search', link: blob('.scratch/search/feature.md') },
      { title: 'Wish list', link: blob('.scratch/wishlist/feature.md') },
    ]);
    expect(features[0]?.record.split('\n')[0]).toBe('Feature: basket');
  });

  it('drops a Feature whose feature file says Status: dropped, and no other', async () => {
    const { features } = await trackerOf();

    expect(features.filter(({ dropped }) => dropped).map(({ title }) => title)).toEqual([
      'Loyalty points',
    ]);
  });

  it('hands on a folder without a feature file with an empty record, so that it is reported and not skipped', async () => {
    const withoutFile: Recording = {
      ...recording,
      exchanges: recording.exchanges.map((exchange) =>
        exchange.request.path === '/repos/acme/shop/git/trees/main?recursive=1'
          ? {
              ...exchange,
              response: {
                ...exchange.response,
                body: {
                  ...(exchange.response.body as object),
                  tree: [
                    ...((exchange.response.body as { tree: unknown[] }).tree ?? []),
                    { path: '.scratch/orphan/issues/01-lost.md', type: 'blob', sha: 'abc' },
                  ],
                },
              },
            }
          : exchange,
      ),
    };
    withoutFile.exchanges.push({
      request: {
        method: 'GET',
        path: '/repos/acme/shop/contents/.scratch/orphan/issues/01-lost.md?ref=main',
      },
      response: {
        status: 200,
        body: {
          encoding: 'base64',
          content: Buffer.from('orphan.T1\n\nStatus: needs-triage\n').toString('base64'),
          html_url: blob('.scratch/orphan/issues/01-lost.md'),
        },
      },
    });

    const { features } = await trackerOf({ fetch: replayFetch(withoutFile) });

    expect(features.find(({ title }) => title === 'orphan')).toEqual({
      record: '',
      title: 'orphan',
      dropped: false,
      link: 'https://github.com/acme/shop/tree/main/.scratch/orphan',
    });
  });
});

describe('the local markdown store reads Tickets', () => {
  it('returns the files of the issues folders with the Status: line as the status and the file name as the title', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.map(({ title, status, link }) => ({ title, status, link }))).toEqual([
      {
        title: 'Add a product to the basket',
        status: 'ready-for-agent',
        link: blob('.scratch/basket/issues/01-add-a-product-to-the-basket.md'),
      },
      {
        title: 'Change the quantity of a product',
        status: 'ready-for-agent',
        link: blob('.scratch/basket/issues/02-change-the-quantity-of-a-product.md'),
      },
      {
        // Added by an open pull request: it waits for approval, and everybody sees it.
        title: 'Confirm the order',
        status: 'needs-triage',
        link: expect.stringMatching(
          /^https:\/\/github\.com\/acme\/shop\/blob\/[0-9a-f]+\/\.scratch\/checkout\/issues\/01-confirm-the-order\.md$/,
        ),
      },
      {
        title: 'Take a card payment',
        status: 'ready-for-agent',
        link: blob('.scratch/payments/issues/01-take-a-card-payment.md'),
      },
      {
        title: 'Search products by name',
        status: 'needs-triage',
        link: blob('.scratch/search/issues/01-search-products-by-name.md'),
      },
    ]);
  });

  it('keeps the text of the file, which opens with the Ticket ID', async () => {
    const { tickets } = await trackerOf();

    expect(tickets[0]?.text).toBe(
      'basket.T1\n\nStatus: ready-for-agent\nTraces to: basket/S1\n\n## What to build\n\nAdd a product to the basket.',
    );
  });

  it('turns the file numbers of the Blocked by: line into the links of the Tickets that block it', async () => {
    const { tickets } = await trackerOf();

    expect(tickets[0]?.blockedBy).toEqual([]);
    expect(tickets[1]?.blockedBy).toEqual([
      blob('.scratch/basket/issues/01-add-a-product-to-the-basket.md'),
    ]);
  });
});

describe('the local markdown store reads Questions', () => {
  it('returns the files of the questions folders, open unless the Status: line says answered or closed', async () => {
    const { questions } = await trackerOf();

    expect(questions).toEqual([
      {
        text: 'reviews.Q1\n\nWho may write a review?',
        open: true,
        link: blob('.scratch/reviews/questions/01-who-may-write-a-review.md'),
      },
    ]);
  });
});

describe('the local markdown store reads the default branch on GitHub', () => {
  it('asks GitHub for the files of the default branch and of open pull requests, and nothing else', async () => {
    const asked: string[] = [];
    const replay = replayFetch(recording);
    await trackerOf({
      fetch: async (url, init) => {
        asked.push(`${init?.method ?? 'GET'} ${new URL(url).host}`);
        return replay(url, init);
      },
    });

    expect(new Set(asked)).toEqual(new Set(['GET api.github.com']));
  });

  it('gives facts in the form that the shared set of checks asks for', async () => {
    const facts = await trackerOf();

    expect(checkSourceFacts({ tracker: facts })).toEqual([]);
  });
});

describe('the local markdown store when it cannot read', () => {
  it('says which GitHub credential is missing', async () => {
    const reading = await readRecorded({ environment: {} });

    expect(reading).toMatchObject({
      failure: 'no-credentials',
      unavailable: expect.stringContaining('No GitHub credential'),
    });
  });

  it('names the repository when GitHub does not know it', async () => {
    const reading = await readRecorded({
      fetch: async () => ({ status: 404, json: async () => ({}) }),
    });

    expect(reading).toMatchObject({
      failure: 'not-found',
      unavailable: expect.stringContaining('acme/shop'),
    });
  });

  it('says that the tree is too large to read when GitHub cuts it', async () => {
    const reading = await readRecorded({
      fetch: async () => ({
        status: 200,
        json: async () => ({ truncated: true, tree: [] }),
      }),
    });

    expect(reading).toMatchObject({ unavailable: expect.stringContaining('too many files') });
  });

  it('asks for the code block when the Project configuration has none', async () => {
    const reading = await readRecorded({
      configuration: { tracker: { kind: 'local-markdown', folder: '.scratch' } },
    });

    expect(reading).toMatchObject({ unavailable: expect.stringContaining('"code" block') });
  });

  it('refuses a Tracker of another kind', async () => {
    const reading = await readRecorded({
      configuration: { tracker: { kind: 'github-issues', repository: 'acme/shop' } },
    });

    expect(reading).toMatchObject({ unavailable: expect.stringContaining('"local-markdown"') });
  });
});

describe('registering the local markdown store', () => {
  it('registers it for the Trackers of kind local-markdown', () => {
    const registry = createSourceRegistry();

    registerLocalMarkdownSource(registry, {
      fetch: replayFetch(recording),
      environment: {},
      loginToken: async () => undefined,
    });

    expect(registry.findAsync('tracker', 'local-markdown')).toBeTypeOf('function');
  });
});
