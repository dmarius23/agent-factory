import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedEntryPoint, InventedFeature } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

function snapshotOf(entryPoints: InventedEntryPoint[], features: Record<string, InventedFeature>) {
  let builder = inventProject();
  for (const [name, invented] of Object.entries(features))
    builder = builder.feature(name, invented);
  return buildProjectSnapshot({ ...builder.inventory(...entryPoints).build(), now });
}

function contentOf(snapshot: ReturnType<typeof snapshotOf>, feature: string) {
  return snapshot.features
    .find(({ name }) => name === feature)
    ?.findings?.find(({ by }) => by === 'coverage')?.content;
}

const TRACE = [{ tracesTo: 'legacy:GET /invoices' }];
const INVOICES: InventedEntryPoint = { name: 'GET /invoices', feature: 'payments' };

describe('the state of an entry point: the first row of the table that applies', () => {
  it.each([
    [
      'a reason in the Retired column, whatever else is true',
      { ...INVOICES, retired: 'Replaced by the portal' },
      'approved',
      TRACE,
      'retired',
    ],
    [
      'a reason in the Retired column and no User story',
      { ...INVOICES, retired: 'Dropped' },
      'approved',
      undefined,
      'retired',
    ],
    ['a User story of an approved Spec traces to it', INVOICES, 'approved', TRACE, 'covered'],
    ['the Spec was approved again after an edit', INVOICES, 'approved-again', TRACE, 'covered'],
    ['only a Spec that is submitted traces to it', INVOICES, 'submitted', TRACE, 'in-draft'],
    [
      'only an edit made after the approval traces to it',
      INVOICES,
      'approved-then-edited',
      TRACE,
      'in-draft',
    ],
    [
      'only a Spec that was written and never submitted traces to it',
      INVOICES,
      'written',
      TRACE,
      'in-draft',
    ],
    ['no User story traces to it', INVOICES, 'approved', undefined, 'gap'],
  ] as const)('is %s: %s', (_when, entryPoint, spec, userStories, state) => {
    const snapshot = snapshotOf([{ ...entryPoint }], {
      payments: { spec, ...(userStories === undefined ? {} : { userStories: [...userStories] }) },
    });

    expect(contentOf(snapshot, 'payments')).toMatchObject({
      entryPoints: [{ name: 'GET /invoices', state }],
    });
  });
});

describe('the numbers of a Feature', () => {
  it('count covered, in draft, retired and gaps out of the total, and the percentage', () => {
    const snapshot = snapshotOf(
      [
        { name: 'GET /invoices', feature: 'payments' },
        { name: 'POST /invoices', feature: 'payments' },
        { name: 'GET /refunds', feature: 'payments' },
        { name: 'FaxReport', feature: 'payments', kind: 'report', retired: 'Nobody sends faxes' },
        { name: 'GET /cards', feature: 'payments' },
        { name: 'GET /receipts', feature: 'payments' },
        { name: 'GET /exports', feature: 'payments' },
      ],
      {
        payments: {
          spec: 'approved',
          userStories: [
            { tracesTo: 'legacy:GET /invoices, legacy:POST /invoices' },
            { tracesTo: 'legacy:GET /refunds' },
          ],
        },
      },
    );

    expect(contentOf(snapshot, 'payments')).toMatchObject({
      covered: 3,
      inDraft: 0,
      retired: 1,
      gaps: 3,
      total: 7,
      percent: 57,
    });
  });

  it('count an entry point that only a Spec that is not approved traces to as in draft', () => {
    const snapshot = snapshotOf([INVOICES, { name: 'GET /refunds', feature: 'payments' }], {
      payments: { spec: 'submitted', userStories: TRACE },
    });

    expect(contentOf(snapshot, 'payments')).toMatchObject({
      covered: 0,
      inDraft: 1,
      gaps: 1,
      total: 2,
      percent: 0,
    });
  });

  it('count a retired entry point as covered in the percentage', () => {
    const snapshot = snapshotOf([{ ...INVOICES, retired: 'Dropped' }], {
      payments: { spec: 'approved' },
    });

    expect(contentOf(snapshot, 'payments')).toMatchObject({ covered: 0, retired: 1, percent: 100 });
  });

  it('list the gaps of the Feature, each with its kind and its place in the code', () => {
    const snapshot = snapshotOf(
      [
        { name: 'GET /invoices', feature: 'payments', where: 'src/Invoices.cs' },
        {
          name: 'NightlyBilling job',
          feature: 'payments',
          kind: 'batch job',
          where: 'src/Jobs/NightlyBilling.cs',
        },
        { name: 'GET /refunds', feature: 'payments' },
      ],
      { payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /refunds' }] } },
    );

    expect(contentOf(snapshot, 'payments')).toMatchObject({
      gapList: [
        { name: 'GET /invoices', kind: 'route', where: 'src/Invoices.cs' },
        { name: 'NightlyBilling job', kind: 'batch job', where: 'src/Jobs/NightlyBilling.cs' },
      ],
    });
  });
});

describe('the entry points that are assigned to no Feature', () => {
  it('are counted and listed for the project', () => {
    const snapshot = snapshotOf(
      [
        INVOICES,
        { name: 'NightlyBilling job', kind: 'batch job', where: 'src/Jobs/NightlyBilling.cs' },
        { name: 'InvoiceListScreen', kind: 'screen' },
      ],
      { payments: { spec: 'approved' } },
    );

    expect(snapshot.coverage?.unassigned).toEqual({
      count: 2,
      entryPoints: [
        { name: 'NightlyBilling job', kind: 'batch job', where: 'src/Jobs/NightlyBilling.cs' },
        { name: 'InvoiceListScreen', kind: 'screen', where: 'src/Legacy.cs' },
      ],
    });
  });

  it('leave out a retired entry point, which needs no Feature (Spec S15)', () => {
    const snapshot = snapshotOf(
      [{ name: 'OldReport', kind: 'report', retired: 'Replaced by the portal' }, INVOICES],
      { payments: { spec: 'approved' } },
    );

    expect(snapshot.coverage?.unassigned).toEqual({ count: 0, entryPoints: [] });
  });

  it('are none when every entry point is assigned', () => {
    const snapshot = snapshotOf([INVOICES], { payments: { spec: 'approved' } });

    expect(snapshot.coverage?.unassigned).toEqual({ count: 0, entryPoints: [] });
  });

  it('are not reported in a project without an inventory', () => {
    const snapshot = buildProjectSnapshot({
      ...inventProject().feature('payments', { spec: 'approved' }).build(),
      now,
    });

    expect(snapshot.coverage).toBeUndefined();
  });
});

describe('the problems of the comparison', () => {
  function coverageProblems(
    entryPoints: InventedEntryPoint[],
    features: Record<string, InventedFeature>,
  ) {
    return snapshotOf(entryPoints, features).problems.filter(({ code }) =>
      code.startsWith('coverage-'),
    );
  }

  it('reports a covered entry point that a User story of another Feature covers, and counts it as covered', () => {
    const entryPoints = [INVOICES];
    const features = {
      payments: { spec: 'approved' },
      customers: { spec: 'approved', userStories: TRACE },
    } as const;

    const snapshot = snapshotOf(entryPoints, features);

    expect(contentOf(snapshot, 'payments')).toMatchObject({ covered: 1, gaps: 0 });
    expect(coverageProblems(entryPoints, features)).toMatchObject([
      {
        code: 'coverage-covered-by-another-feature',
        severity: 'warning',
        artifact: 'legacy:GET /invoices',
        message: expect.stringContaining('customers/S1'),
      },
    ]);
  });

  it('reports a trace to an entry point that is not in the inventory', () => {
    const problems = coverageProblems([INVOICES], {
      payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoice' }] },
    });

    expect(problems).toMatchObject([
      {
        code: 'coverage-trace-to-unknown-entry-point',
        artifact: 'payments/S1',
        message: expect.stringContaining('GET /invoice'),
      },
    ]);
  });

  it.each([
    ['unknown', { name: 'GET /invoices', feature: 'shipping' }, {}],
    ['dropped', INVOICES, { dropped: true }],
  ])('reports an entry point assigned to a Feature that is %s', (_kind, entryPoint, extra) => {
    const problems = coverageProblems([entryPoint], { payments: { spec: 'approved', ...extra } });

    expect(problems).toMatchObject([
      {
        code: 'coverage-entry-point-of-unknown-feature',
        artifact: 'legacy:GET /invoices',
        message: expect.stringContaining(entryPoint.feature ?? ''),
      },
    ]);
  });

  it('reports two rows with the same name, and counts the entry point once', () => {
    const entryPoints = [INVOICES, { name: 'GET /invoices', feature: 'payments' }];
    const features = { payments: { spec: 'approved' } } as const;

    expect(contentOf(snapshotOf(entryPoints, features), 'payments')).toMatchObject({ total: 1 });
    expect(coverageProblems(entryPoints, features)).toMatchObject([
      { code: 'coverage-entry-point-twice', artifact: 'legacy:GET /invoices' },
    ]);
  });

  it.each([['webhook'], ['']])('reports the kind "%s", which is not in the list', (kind) => {
    const problems = coverageProblems([{ ...INVOICES, kind }], { payments: { spec: 'approved' } });

    expect(problems).toMatchObject([
      {
        code: 'coverage-entry-point-kind-unknown',
        artifact: 'legacy:GET /invoices',
        message: expect.stringContaining('route, screen, batch job, report, command or other'),
      },
    ]);
  });

  it.each([['route'], ['screen'], ['batch job'], ['report'], ['command'], ['other']])(
    'accepts the kind %s',
    (kind) => {
      expect(coverageProblems([{ ...INVOICES, kind }], { payments: { spec: 'approved' } })).toEqual(
        [],
      );
    },
  );

  it('reports nothing in a project without an inventory', () => {
    const snapshot = buildProjectSnapshot({
      ...inventProject().feature('payments', { spec: 'approved', userStories: TRACE }).build(),
      now,
    });

    expect(snapshot.problems.filter(({ code }) => code.startsWith('coverage-'))).toEqual([]);
  });
});
