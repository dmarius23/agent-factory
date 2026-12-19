import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StoreReading } from '../cli/source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import { parseArtifact } from '../conventions/index.js';
import { createConfluenceSource } from './confluence-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';
import { checkSourceFacts } from './source-checks.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/confluence-legacy-inventory.json', import.meta.url), 'utf8'),
) as Recording;

const configuration = (inventoryPage?: string): ProjectConfiguration => ({
  specStore: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'AgentFacto',
    parentPage: '700000001',
    ...(inventoryPage === undefined ? {} : { inventoryPage }),
  },
});

async function read(inventoryPage?: string): Promise<{ reading: StoreReading; paths: string[] }> {
  const replay = replayFetch(recording);
  const paths: string[] = [];
  const fetch: HttpFetch = async (url, init) => {
    paths.push(new URL(url).pathname + new URL(url).search);
    return replay(url, init);
  };
  const source = createConfluenceSource({
    fetch,
    environment: { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' },
    pageSize: 2,
  });
  return { reading: await source(configuration(inventoryPage)), paths };
}

async function specStoreOf(inventoryPage?: string) {
  const { reading } = await read(inventoryPage);
  if (!('facts' in reading) || reading.facts.specStore === undefined) {
    throw new Error(`The Confluence store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.specStore;
}

describe('the inventory of legacy entry points in Confluence', () => {
  it('is the page of the space whose title the Project configuration names, with its version and a link to it', async () => {
    const { inventory } = await specStoreOf('Legacy system');

    expect(inventory).toMatchObject({
      version: '7',
      link: 'https://example.atlassian.net/wiki/spaces/AgentFacto/pages/700000009/Legacy+system',
    });
  });

  it('holds its Scanned and Confirmed by lines', async () => {
    const { inventory } = await specStoreOf('Legacy system');

    expect(inventory?.text).toContain('Scanned: src/Invoices, src/Screens, src/Jobs');
    expect(inventory?.text).toContain('Confirmed by: Ana Pop, 2026-12-09');
  });

  it('holds a table that the parser of the conventions reads as one row for each entry point', async () => {
    const { inventory } = await specStoreOf('Legacy system');

    const rows = parseArtifact(inventory?.text ?? '', 'inventory').lines.flatMap((line) =>
      line.kind === 'inventory-row'
        ? [[line.entryPoint, line.entryKind, line.feature, line.retired, line.where]]
        : [],
    );
    expect(rows).toEqual([
      ['GET /invoices', 'route', 'payments', '', 'src/Invoices/InvoiceController.cs'],
      ['InvoiceListScreen', 'screen', 'payments', '', 'src/Screens/InvoiceListScreen.cs'],
      [
        'NightlyBilling job',
        'batch job',
        '',
        'Replaced by the payment provider',
        'src/Jobs/NightlyBilling.cs',
      ],
    ]);
  });

  it('is left out, and no page is looked for, when the Project configuration names no page', async () => {
    const { reading, paths } = await read();

    expect(reading).toMatchObject({ facts: { specStore: { specs: expect.any(Array) } } });
    expect('facts' in reading && reading.facts.specStore?.inventory).toBeUndefined();
    expect(paths.filter((path) => path.includes('title='))).toEqual([]);
  });

  it('is unavailable, naming the setting to correct, when the space has no page of that title', async () => {
    const { reading } = await read('Old system');

    expect(reading).toEqual({
      failure: 'not-found',
      unavailable:
        'Confluence has no page "Old system" in the space "AgentFacto" on example.atlassian.net. Correct "inventory-page" under "spec-store" in docs/agents/issue-tracker.md, or leave it out when the Project replaces no legacy system.',
    });
  });
});

describe('whether a Spec was extracted or written, in Confluence', () => {
  it('is read from the Source row of the page of each Spec, and left out when the page has none', async () => {
    const { specs } = await specStoreOf();

    expect(specs.map(({ feature, origin }) => [feature, origin])).toEqual([
      ['payments', 'extracted'],
      ['returns', 'written'],
      ['search', undefined],
    ]);
  });
});

describe('the shared set of checks, for the Confluence facts of the inventory', () => {
  it('finds nothing wrong', async () => {
    expect(checkSourceFacts({ specStore: await specStoreOf('Legacy system') })).toEqual([]);
  });
});
