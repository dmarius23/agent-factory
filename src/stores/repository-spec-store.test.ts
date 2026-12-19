import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { gitIn } from '../cli/local-machine.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import { parseArtifact } from '../conventions/index.js';
import type { ProjectConfiguration } from '../conventions/index.js';
import type { ApprovalFacts, SpecStoreFacts } from '../core/index.js';
import {
  createRepositorySpecSource,
  registerRepositorySpecSource,
} from './repository-spec-store.js';
import type { RepositorySpecStoreOptions } from './repository-spec-store.js';
import { replayFetch } from './recording.js';
import type { HttpFetch, Recording } from './recording.js';
import { checkSourceFacts } from './source-checks.js';

const configuration: ProjectConfiguration = {
  specStore: {
    kind: 'repository-files',
    folder: 'docs/specs',
    requirementsFile: 'docs/requirements.md',
  },
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
};

const people = {
  ana: { name: 'Ana Pop', email: 'ana@example.com' },
  dan: { name: 'Dan Marin', email: 'dan@example.com' },
  bo: { name: 'Bo Ionescu', email: 'bo@example.com' },
};

function git(folder: string, who: keyof typeof people, when: string, ...args: string[]): string {
  const { name, email } = people[who];
  return execFileSync('git', args, {
    cwd: folder,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: email,
      ...(when === 'now' ? {} : { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .toString()
    .trim();
}

let clone: string;
/** The commit hashes of the small repository, which the recording names in double braces. */
const hashes: Record<string, string> = {};
let recording: Recording;

const SEARCH_SPEC = [
  'Feature: search',
  'Source: Written.',
  '',
  'S1: As a customer, I want to search the catalogue, so that I find a product.',
  'Traces to: REQ-1',
].join('\n');
const PAYMENTS_SPEC = [
  'Feature: payments',
  'Source: Extracted from legacy-billing@4f2a9c1 (src/Invoices)',
  '',
  'S1: As a customer, I want to pay by card, so that I get my order.',
  'Traces to: REQ-2',
].join('\n');
const INVENTORY = [
  'Scanned: src/Invoices, src/Jobs',
  'Confirmed by: Ana Pop, 2026-12-09',
  '',
  '| Entry point | Kind | Feature | Retired | Where in the code |',
  '| --- | --- | --- | --- | --- |',
  '| GET /invoices | route | payments | | src/Invoices/InvoiceController.cs |',
  '| NightlyBilling job | batch job | | Replaced by the payment provider | src/Jobs/NightlyBilling.cs |',
  '',
].join('\n');
const CHECKOUT_SPEC =
  'Feature: checkout\n\nS1: As a customer, I want one page to check out, so that I am quick.\n';

/**
 * A small project. `main` holds the Spec of search (committed straight to `main`), of payments and
 * of checkout (both merged from approved pull requests); after the merge Dan edited the Spec of
 * checkout straight on `main`. The Spec of shipping is only in a branch, which has an open pull
 * request. The clone of Ana is out of date: the last commit of Dan is on the remote only.
 */
beforeAll(() => {
  const root = mkdtempSync(join(tmpdir(), 'repository-spec-store-'));
  const remote = join(root, 'remote.git');
  const work = join(root, 'work');
  clone = join(root, 'ana');
  git(root, 'ana', '2026-12-01T09:00:00+00:00', 'init', '--bare', '--initial-branch=main', remote);
  git(root, 'ana', '2026-12-01T09:00:00+00:00', 'clone', remote, work);
  git(work, 'ana', '2026-12-01T09:00:00+00:00', 'checkout', '-b', 'main');
  mkdirSync(join(work, 'docs', 'specs'), { recursive: true });
  writeFileSync(
    join(work, 'docs', 'requirements.md'),
    '# Requirements\n\n- REQ-1: Search\n- REQ-2: Pay\n',
  );
  writeFileSync(join(work, 'docs', 'specs', 'README.md'), 'How to write a Spec.\n');
  writeFileSync(join(work, 'docs', 'specs', 'search.md'), SEARCH_SPEC);
  mkdirSync(join(work, 'docs', 'specs', 'loyalty'));
  writeFileSync(join(work, 'docs', 'specs', 'loyalty', 'spec.md'), 'Feature: loyalty\n');
  writeFileSync(join(work, 'docs', 'specs', 'loyalty', 'notes.md'), 'Ideas.\n');
  git(work, 'ana', '2026-12-01T10:00:00+02:00', 'add', '.');
  git(work, 'ana', '2026-12-01T10:00:00+02:00', 'commit', '-m', 'Start the Specs');
  hashes['version:search'] = git(work, 'ana', 'now', 'rev-parse', 'HEAD');
  git(work, 'ana', 'now', 'push', 'origin', 'main');

  const merged = (feature: string, text: string, branchAt: string, mergeAt: string): void => {
    git(work, 'ana', branchAt, 'checkout', '-b', `${feature}-spec`, 'main');
    writeFileSync(join(work, 'docs', 'specs', `${feature}.md`), text);
    git(work, 'ana', branchAt, 'add', '.');
    git(work, 'ana', branchAt, 'commit', '-m', `Spec of ${feature}`);
    hashes[`version:${feature}`] = git(work, 'ana', 'now', 'rev-parse', 'HEAD');
    hashes[`approved:${feature}`] = hashes[`version:${feature}`] ?? '';
    git(work, 'bo', mergeAt, 'checkout', 'main');
    git(
      work,
      'bo',
      mergeAt,
      'merge',
      '--no-ff',
      '-m',
      `Merge the Spec of ${feature}`,
      `${feature}-spec`,
    );
    hashes[`merge:${feature}`] = git(work, 'bo', 'now', 'rev-parse', 'HEAD');
  };
  merged('payments', PAYMENTS_SPEC, '2026-12-03T09:00:00+00:00', '2026-12-04T10:30:00+00:00');
  merged('checkout', CHECKOUT_SPEC, '2026-12-05T09:00:00+00:00', '2026-12-06T11:00:00+00:00');
  hashes['merge:form'] = hashes['merge:payments'] ?? '';
  writeFileSync(
    join(work, 'docs', 'specs', 'checkout.md'),
    `${CHECKOUT_SPEC}\nS2: As a customer, I want to save my address, so that I am quick.\n`,
  );
  git(work, 'dan', '2026-12-08T15:00:00+02:00', 'commit', '-am', 'Add saving the address');
  hashes['version:checkout'] = git(work, 'dan', 'now', 'rev-parse', 'HEAD');
  git(work, 'dan', 'now', 'branch', '-D', 'payments-spec', 'checkout-spec');

  mkdirSync(join(work, 'legacy'));
  writeFileSync(join(work, 'legacy', 'entry-points.md'), '# Legacy system\n');
  git(work, 'ana', '2026-12-08T16:00:00+00:00', 'add', '.');
  git(work, 'ana', '2026-12-08T16:00:00+00:00', 'commit', '-m', 'Start the inventory');
  writeFileSync(join(work, 'legacy', 'entry-points.md'), INVENTORY);
  git(work, 'ana', '2026-12-09T14:30:00+00:00', 'commit', '-am', 'Confirm the inventory');
  hashes['version:inventory'] = git(work, 'ana', 'now', 'rev-parse', 'HEAD');

  git(work, 'ana', '2026-12-10T09:00:00+00:00', 'checkout', '-b', 'shipping-spec', 'main');
  writeFileSync(join(work, 'docs', 'specs', 'shipping.md'), 'Feature: shipping\n');
  git(work, 'ana', '2026-12-10T09:00:00+00:00', 'add', '.');
  git(work, 'ana', '2026-12-10T09:00:00+00:00', 'commit', '-m', 'Spec of shipping');
  git(work, 'ana', 'now', 'push', 'origin', 'main', 'shipping-spec');

  // Ana cloned before the last commit of Dan and the branch of shipping.
  git(root, 'ana', 'now', 'clone', remote, clone);
  git(work, 'dan', 'now', 'checkout', 'main');
  writeFileSync(join(work, 'docs', 'specs', 'later.md'), 'Feature: later\n');
  git(work, 'dan', '2026-12-12T09:00:00+00:00', 'add', '.');
  git(work, 'dan', '2026-12-12T09:00:00+00:00', 'commit', '-m', 'Spec of later');
  git(work, 'dan', 'now', 'push', 'origin', 'main');
  hashes['version:later'] = git(work, 'dan', 'now', 'rev-parse', 'HEAD');

  let text = readFileSync(
    new URL('./recordings/github-acme-shop-spec-pulls.json', import.meta.url),
    'utf8',
  );
  for (const [key, hash] of Object.entries(hashes)) text = text.replaceAll(`{{${key}}}`, hash);
  recording = JSON.parse(text) as Recording;
});

const environment = { GH_TOKEN: 'tok-from-environment' };

function source(overrides: Partial<RepositorySpecStoreOptions> = {}) {
  const requests: { method: string; url: string; body?: unknown }[] = [];
  const replay = replayFetch(recording);
  const fetch: HttpFetch = async (url, init) => {
    requests.push({
      method: init?.method ?? 'GET',
      url,
      ...(init?.body === undefined ? {} : { body: JSON.parse(init.body) as unknown }),
    });
    return replay(url, init);
  };
  return {
    requests,
    read: createRepositorySpecSource({
      fetch,
      environment,
      git: gitIn(clone),
      loginToken: async () => undefined,
      ...overrides,
    }),
  };
}

async function read(overrides?: Partial<RepositorySpecStoreOptions>, config = configuration) {
  const reading = await source(overrides).read(config);
  if (!('facts' in reading)) throw new Error(`The store gave no facts: ${JSON.stringify(reading)}`);
  return reading.facts as { specStore: SpecStoreFacts; approvals: ApprovalFacts };
}

describe('the Specs of the folder', () => {
  it('are one per markdown file, each given to the Feature whose short name is the name of the file', async () => {
    const { specStore } = await read();
    expect(specStore.specs.map(({ feature }) => feature).sort()).toEqual([
      'checkout',
      'later',
      'loyalty',
      'payments',
      'search',
    ]);
  });

  it('hold the text of the file with its User stories and their Traces to lines', async () => {
    const { specStore } = await read();
    expect(specStore.specs.find(({ feature }) => feature === 'search')?.text).toBe(SEARCH_SPEC);
  });

  it('are found in a folder of the Feature too, as <feature>/spec.md, and the other files there are not Specs', async () => {
    const { specStore } = await read();
    expect(specStore.specs.find(({ feature }) => feature === 'loyalty')?.text).toBe(
      'Feature: loyalty\n',
    );
  });

  it('read the requirements list from the configured file', async () => {
    const { specStore } = await read();
    expect(specStore.requirements).toEqual({
      text: '# Requirements\n\n- REQ-1: Search\n- REQ-2: Pay\n',
      link: 'https://github.com/acme/shop/blob/main/docs/requirements.md',
    });
  });

  it('leave the requirements out when the Project configuration names no file', async () => {
    const { specStore } = await read(undefined, {
      ...configuration,
      specStore: { kind: 'repository-files', folder: 'docs/specs' },
    });
    expect(specStore.requirements).toBeUndefined();
  });

  it('have as their link the place of the file on the default branch', async () => {
    const { specStore } = await read();
    expect(specStore.specs.find(({ feature }) => feature === 'search')?.link).toBe(
      'https://github.com/acme/shop/blob/main/docs/specs/search.md',
    );
  });
});

describe('the inventory of legacy entry points', () => {
  const withInventory = {
    ...configuration,
    specStore: { ...configuration.specStore, inventoryFile: 'legacy/entry-points.md' },
  } as ProjectConfiguration;

  it('is the file that the Project configuration names, on the default branch, with a link to it', async () => {
    const { specStore } = await read(undefined, withInventory);
    expect(specStore.inventory).toEqual({
      text: INVENTORY,
      version: hashes['version:inventory'],
      link: 'https://github.com/acme/shop/blob/main/legacy/entry-points.md',
    });
  });

  it('holds its Scanned and Confirmed by lines and one row for each entry point', async () => {
    const { specStore } = await read(undefined, withInventory);
    const parsed = parseArtifact(specStore.inventory?.text ?? '', 'inventory');
    expect(specStore.inventory?.text).toContain('Confirmed by: Ana Pop, 2026-12-09');
    expect(
      parsed.lines.flatMap((line) => (line.kind === 'inventory-row' ? [line.entryPoint] : [])),
    ).toEqual(['GET /invoices', 'NightlyBilling job']);
  });

  it('is left out when the Project configuration names no file', async () => {
    const { specStore } = await read();
    expect(specStore.inventory).toBeUndefined();
  });

  it('is not one of the Specs, though it is in the repository', async () => {
    const { specStore } = await read(undefined, withInventory);
    expect(specStore.specs.map(({ feature }) => feature)).not.toContain('entry-points');
  });

  it('is left out, and the Specs are still read, when the file does not exist yet', async () => {
    const reading = await source().read({
      ...withInventory,
      specStore: { ...withInventory.specStore, inventoryFile: 'legacy/missing.md' },
    } as ProjectConfiguration);
    expect(reading).toMatchObject({ facts: { specStore: { specs: expect.any(Array) } } });
    expect('facts' in reading && reading.facts.specStore?.inventory).toBeUndefined();
  });

  it('is unavailable when git fails, as it is for the Specs', async () => {
    const real = gitIn(clone);
    const reading = await source({
      git: async (args) => {
        if (args[0] === 'ls-tree') throw new Error('fatal: not a git repository');
        return real(args);
      },
    }).read(withInventory as ProjectConfiguration);
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('git failed') });
  });

  it('passes the shared checks together with the Specs', async () => {
    const { specStore } = await read(undefined, withInventory);
    expect(checkSourceFacts({ specStore })).toEqual([]);
  });
});

describe('whether a Spec was extracted or written', () => {
  it.each([
    ['payments', 'extracted'],
    ['search', 'written'],
    ['checkout', undefined],
  ])('is read from the Source line of the file of %s: %s', async (feature, origin) => {
    const { specStore } = await read();
    expect(specStore.specs.find((spec) => spec.feature === feature)?.origin).toBe(origin);
  });
});

describe('the version of a Spec', () => {
  it.each([
    ['search', 'Ana Pop', 'ana-pop', '2026-12-01T08:00:00Z'],
    ['payments', 'Ana Pop', 'ana-pop', '2026-12-03T09:00:00Z'],
    ['checkout', 'Dan Marin', 'dan-marin', '2026-12-08T13:00:00Z'],
  ])(
    'of %s is the last commit that changed its file, made by %s (%s) at %s',
    async (feature, name, account, at) => {
      const { specStore } = await read();
      const spec = specStore.specs.find((entry) => entry.feature === feature);
      expect(spec).toMatchObject({
        version: hashes[`version:${feature}`],
        editedBy: { name, account },
        editedAt: at,
      });
    },
  );

  it('is the commit of the remote branch, though the clone is out of date', async () => {
    const { specStore } = await read();
    expect(specStore.specs.find(({ feature }) => feature === 'later')).toMatchObject({
      version: hashes['version:later'],
      editedAt: '2026-12-12T09:00:00Z',
    });
  });

  it('names the author as it is in git when GitHub does not know the commit', async () => {
    const { specStore } = await read({
      fetch: async (url, init) =>
        url.includes('/commits/')
          ? { status: 404, json: async () => ({}) }
          : replayFetch(recording)(url, init),
    });
    expect(specStore.specs.find(({ feature }) => feature === 'checkout')?.editedBy).toEqual({
      name: 'Dan Marin',
      account: 'Dan Marin',
    });
  });
});

describe('the approvals', () => {
  it('count a Spec in an open pull request as submitted, at the time the pull request was opened', async () => {
    const { approvals } = await read();
    expect(approvals.features.find(({ feature }) => feature === 'shipping')).toEqual({
      feature: 'shipping',
      specSubmitted: { at: '2026-12-10T08:00:00Z', link: 'https://github.com/acme/shop/pull/22' },
      specApprovals: [],
      breakdownApprovals: [],
    });
  });

  it('count an approving review followed by the merge as the approval, with the reviewer, the time of the merge and the version', async () => {
    const { approvals } = await read();
    expect(approvals.features.find(({ feature }) => feature === 'payments')).toEqual({
      feature: 'payments',
      specSubmitted: { at: '2026-12-03T08:00:00Z', link: 'https://github.com/acme/shop/pull/20' },
      specApprovals: [
        {
          by: { name: 'bo-ionescu', account: 'bo-ionescu' },
          at: '2026-12-04T10:30:00Z',
          version: hashes['version:payments'],
          link: 'https://github.com/acme/shop/pull/20',
        },
      ],
      breakdownApprovals: [],
    });
  });

  it('take the last review of a reviewer, so that approving after requesting changes is an approval', async () => {
    const { approvals } = await read();
    expect(
      approvals.features.find(({ feature }) => feature === 'checkout')?.specApprovals,
    ).toMatchObject([{ by: { account: 'bo-ionescu' }, at: '2026-12-06T11:00:00Z' }]);
  });

  it('keep the version that was merged when the file was changed on the default branch afterwards, so that the edit is seen', async () => {
    const { approvals, specStore } = await read();
    const approved = approvals.features.find(({ feature }) => feature === 'checkout')
      ?.specApprovals[0]?.version;
    expect(approved).toBe(hashes['approved:checkout']);
    expect(specStore.specs.find(({ feature }) => feature === 'checkout')?.version).toBe(
      hashes['version:checkout'],
    );
    expect(approved).not.toBe(hashes['version:checkout']);
  });

  it('give nothing for a Spec that was changed on the default branch and never came through a pull request', async () => {
    const { approvals } = await read();
    expect(approvals.features.map(({ feature }) => feature).sort()).toEqual([
      'checkout',
      'payments',
      'shipping',
    ]);
  });

  it('do not count a pull request that was closed without the merge', async () => {
    const { approvals } = await read();
    expect(approvals.features.find(({ feature }) => feature === 'returns')).toBeUndefined();
  });

  it('do not count a merged pull request without an approving review', async () => {
    const reviews = (url: string) => url.includes('/pulls/20/reviews');
    const { approvals } = await read({
      fetch: async (url, init) =>
        reviews(url)
          ? {
              status: 200,
              json: async () => [{ user: { login: 'bo-ionescu' }, state: 'COMMENTED' }],
            }
          : replayFetch(recording)(url, init),
    });
    expect(approvals.features.find(({ feature }) => feature === 'payments')).toBeUndefined();
  });
});

describe('the shared set of checks', () => {
  it('finds nothing wrong with the facts of the store', async () => {
    const facts = await read();
    expect(checkSourceFacts(facts)).toEqual([]);
  });
});

describe('a source that cannot be read', () => {
  it('names the missing credential when there is no login and no token', async () => {
    const reading = await source({ environment: {} }).read(configuration);
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('GH_TOKEN') });
  });

  it('uses the token of the login of the person before the one of the environment', async () => {
    const seen: string[] = [];
    await source({
      environment: {},
      loginToken: async () => 'tok-from-login',
      fetch: async (url, init) => {
        seen.push(init?.headers?.Authorization ?? '');
        return replayFetch(recording)(url, init);
      },
    }).read(configuration);
    expect(seen[0]).toBe('Bearer tok-from-login');
  });

  it.each([
    [401, 'rejected the token'],
    [403, 'does not let this account read the pull requests of acme/shop'],
    [404, 'has no repository acme/shop'],
    [429, 'limits the requests'],
  ])('says what to do when GitHub answers %i', async (status, words) => {
    const reading = await source({
      fetch: async () => ({ status, json: async () => ({}) }),
    }).read(configuration);
    expect(reading).toMatchObject({ unavailable: expect.stringContaining(words) });
  });

  it('names the setting to correct when the clone has no copy of the default branch', async () => {
    const reading = await source().read({
      ...configuration,
      code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'trunk' },
    });
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('"trunk"') });
  });

  it('names the setting to correct when the folder of the Specs holds no file', async () => {
    const reading = await source().read({
      ...configuration,
      specStore: { kind: 'repository-files', folder: 'docs/nowhere' },
    });
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('docs/nowhere') });
  });

  it('names the setting to correct when the requirements file does not exist', async () => {
    const reading = await source().read({
      ...configuration,
      specStore: { kind: 'repository-files', folder: 'docs/specs', requirementsFile: 'docs/no.md' },
    });
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('docs/no.md') });
  });

  it('refuses a Project configuration with another kind of Spec store', async () => {
    const reading: StoreReading = await source().read({
      specStore: {
        kind: 'confluence',
        site: 'example.atlassian.net',
        space: 'SHOP',
        parentPage: '1',
      },
    });
    expect(reading).toMatchObject({ unavailable: expect.stringContaining('repository-files') });
  });
});

describe('registering', () => {
  it('registers the store for the Spec stores of kind repository-files', () => {
    const registry = createSourceRegistry();
    registerRepositorySpecSource(registry, {
      fetch: replayFetch(recording),
      environment,
      git: gitIn(clone),
      loginToken: async () => undefined,
    });
    expect(registry.findAsync('spec-store', 'repository-files')).toBeDefined();
  });
});

describe('the breakdown approvals, which the Tracker keeps', () => {
  it('report the approvals as unreadable, and keep the Specs, when the Tracker cannot be read', async () => {
    const reading = await source().read({
      ...configuration,
      tracker: {
        kind: 'jira',
        site: 'example.atlassian.net',
        project: 'SHOP',
        epicStatuses: {
          specAwaitingApproval: 'Spec awaiting approval',
          specApproved: 'Breakdown awaiting approval',
          breakdownApproved: 'Ready',
          dropped: 'Dropped',
        },
      },
    });

    expect(reading).toMatchObject({
      facts: { specStore: { specs: expect.any(Array) } },
      unreadable: [{ source: 'approvals', failure: 'no-credentials' }],
    });
    expect('facts' in reading && reading.facts.approvals).toBeUndefined();
  });
});

describe('the refresh budget of the repository-files store', () => {
  it('has no probe, so a refresh reads the Specs again with the same 13 requests to GitHub', async () => {
    const { read, requests } = source();

    await read(configuration);
    const first = requests.length;
    await read(configuration);

    expect(first).toBe(13);
    expect(requests.length - first).toBe(first);
  });
});
