import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { FeatureApprovalFacts } from '../core/index.js';
import { checkSourceFacts, createConfluenceSource, replayFetch } from './index.js';
import type { Exchange, Recording } from './index.js';

const read = (name: string): Recording =>
  JSON.parse(readFileSync(new URL(`./recordings/${name}`, import.meta.url), 'utf8')) as Recording;
const confluence = read('shop-sample-confluence.json');
const files = read('shop-sample-github-files.json');

const configuration: ProjectConfiguration = {
  tracker: { kind: 'local-markdown', folder: '.scratch' },
  specStore: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'SHOP',
    parentPage: '1001',
  },
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
};
const ANA = { name: 'ana-pop', account: 'ana-pop' };
const ION = { name: 'ion-radu', account: 'ion-radu' };
const pull = (n: number) => `https://github.com/acme/shop/pull/${n}`;

async function approvalsOf(
  change: (exchanges: Exchange[]) => Exchange[] = (exchanges) => exchanges,
  environment: Record<string, string> = {
    ATLASSIAN_EMAIL: 'ana@example.com',
    ATLASSIAN_API_TOKEN: 'tok-1',
    GH_TOKEN: 'ghp-1',
  },
) {
  const source = createConfluenceSource({
    fetch: replayFetch({
      ...files,
      exchanges: change([...confluence.exchanges, ...files.exchanges]),
    }),
    environment,
    loginToken: async () => undefined,
  });
  return source(configuration);
}

async function featuresOf(
  ...args: Parameters<typeof approvalsOf>
): Promise<FeatureApprovalFacts[]> {
  const reading = await approvalsOf(...args);
  if (!('facts' in reading) || reading.facts.approvals === undefined) {
    throw new Error(`No approvals: ${JSON.stringify(reading)}`);
  }
  return reading.facts.approvals.features;
}

describe('with the Spec in Confluence and the Tracker as local markdown', () => {
  it('reads an approved, merged pull request that adds a Spec approved: line as the Spec approval, with the version of the line', async () => {
    const features = await featuresOf();

    expect(features.find(({ feature }) => feature === 'basket')?.specApprovals).toEqual([
      { by: ANA, at: '2026-12-08T10:00:00Z', version: '3', link: pull(5) },
    ]);
    expect(features.find(({ feature }) => feature === 'search')?.specApprovals).toEqual([
      { by: ION, at: '2026-12-06T11:00:00Z', version: '2', link: pull(6) },
    ]);
  });

  it('counts the merged pull request as the Spec submitted too, at the time it was opened, since an approved Spec was submitted', async () => {
    const features = await featuresOf();

    expect(features.find(({ feature }) => feature === 'basket')?.specSubmitted).toEqual({
      at: '2026-12-07T15:00:00Z',
      link: pull(5),
    });
  });

  it('reads an open pull request that adds the line as the Spec submitted', async () => {
    const features = await featuresOf();

    expect(features.find(({ feature }) => feature === 'checkout')).toEqual({
      feature: 'checkout',
      specSubmitted: { at: '2026-12-10T08:00:00Z', link: pull(8) },
      specApprovals: [],
      breakdownApprovals: [],
    });
  });

  it('reads an approved, merged pull request that adds the Ticket files as the breakdown approval', async () => {
    const features = await featuresOf();

    expect(features.find(({ feature }) => feature === 'basket')?.breakdownApprovals).toEqual([
      { by: ION, at: '2026-12-09T09:00:00Z', link: pull(9) },
    ]);
    expect(features.find(({ feature }) => feature === 'payments')?.breakdownApprovals).toEqual([
      { by: ION, at: '2026-12-04T10:00:00Z', link: pull(10) },
    ]);
  });

  it('gives no entry to a Feature that was never submitted or approved', async () => {
    const features = await featuresOf();

    expect(features.map(({ feature }) => feature)).toEqual([
      'basket',
      'checkout',
      'payments',
      'search',
    ]);
  });

  it.each([
    { what: 'a review that requests changes', review: { state: 'CHANGES_REQUESTED' } },
    { what: 'a review that only comments', review: { state: 'COMMENTED' } },
    { what: 'no review at all', review: undefined },
  ])('does not count a merged pull request with $what as an approval', async ({ review }) => {
    const features = await featuresOf((exchanges) =>
      exchanges.map((exchange) =>
        exchange.request.path === '/repos/acme/shop/pulls/5/reviews?per_page=100&page=1'
          ? {
              ...exchange,
              response: {
                ...exchange.response,
                body:
                  review === undefined
                    ? []
                    : [
                        {
                          user: { login: 'ana-pop' },
                          submitted_at: '2026-12-08T10:00:00Z',
                          ...review,
                        },
                      ],
              },
            }
          : exchange,
      ),
    );

    expect(features.find(({ feature }) => feature === 'basket')?.specApprovals).toEqual([]);
  });

  it('gives facts in the form that the shared set of checks asks for', async () => {
    const approvals = { features: await featuresOf() };

    expect(checkSourceFacts({ approvals })).toEqual([]);
  });

  it('reports the approvals as unreadable, and keeps the Specs, when GitHub cannot be read', async () => {
    const reading = await approvalsOf(undefined, {
      ATLASSIAN_EMAIL: 'ana@example.com',
      ATLASSIAN_API_TOKEN: 'tok-1',
    });

    expect(reading).toMatchObject({
      unreadable: [{ source: 'approvals', failure: 'no-credentials' }],
      facts: { specStore: { specs: expect.any(Array) } },
    });
    expect('facts' in reading && reading.facts.approvals).toBeFalsy();
  });
});
