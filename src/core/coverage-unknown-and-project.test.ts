import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedEntryPoint, InventedFeature, ProjectBuilder } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

const EXTRACTED = 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)';

function snapshotOf(
  features: Record<string, InventedFeature>,
  entryPoints?: InventedEntryPoint[],
  adjust: (builder: ProjectBuilder) => ProjectBuilder = (builder) => builder,
) {
  let builder = inventProject();
  for (const [name, invented] of Object.entries(features))
    builder = builder.feature(name, invented);
  if (entryPoints !== undefined) builder = adjust(builder.inventory(...entryPoints));
  return buildProjectSnapshot({ ...builder.build(), now });
}

function contentOf(snapshot: ReturnType<typeof snapshotOf>, feature: string) {
  return snapshot.features
    .find(({ name }) => name === feature)
    ?.findings?.find(({ by }) => by === 'coverage')?.content;
}

describe('a Feature that has no entry points', () => {
  it('shows Unknown when its Spec was extracted', () => {
    const snapshot = snapshotOf({ billing: { spec: 'approved', source: EXTRACTED } }, []);

    expect(contentOf(snapshot, 'billing')).toEqual({ state: 'unknown', provisional: false });
  });

  it.each([
    ['its Spec was written', { spec: 'approved' }],
    ['it has no Spec yet', {}],
    ['its Spec has no Source line', { spec: 'approved', source: null }],
  ] as const)('shows Not applicable when %s', (_why, feature) => {
    const snapshot = snapshotOf({ billing: feature }, []);

    expect(contentOf(snapshot, 'billing')).toEqual({ state: 'not-applicable', provisional: false });
  });

  it('shows the numbers, not Unknown, when entry points are assigned to an extracted Feature', () => {
    const snapshot = snapshotOf({ billing: { spec: 'approved', source: EXTRACTED } }, [
      { name: 'GET /invoices', feature: 'billing' },
    ]);

    expect(contentOf(snapshot, 'billing')).toMatchObject({ state: 'counted', gaps: 1, total: 1 });
  });

  it('is left out of the findings when the Feature was dropped', () => {
    const snapshot = snapshotOf({ billing: { dropped: true } }, []);

    expect(snapshot.droppedFeatures[0]?.findings).toBeUndefined();
  });
});

describe('the number of the project', () => {
  const features: Record<string, InventedFeature> = {
    payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
    billing: { spec: 'approved', source: EXTRACTED },
    portal: { spec: 'approved' },
  };
  const entryPoints: InventedEntryPoint[] = [
    { name: 'GET /invoices', feature: 'payments' },
    { name: 'GET /refunds', feature: 'payments' },
    { name: 'FaxReport', feature: 'payments', kind: 'report', retired: 'Nobody sends faxes' },
    { name: 'InvoiceListScreen', kind: 'screen' },
  ];

  it('is covered plus retired over the assigned entry points', () => {
    const { coverage } = snapshotOf(features, entryPoints);

    expect(coverage).toMatchObject({
      covered: 1,
      inDraft: 0,
      retired: 1,
      gaps: 1,
      total: 3,
      percent: 67,
    });
  });

  it('leaves out the Features that show Unknown, and lists them', () => {
    const { coverage } = snapshotOf(features, entryPoints);

    expect(coverage?.unknownFeatures).toEqual(['billing']);
  });

  it('does not count the unassigned entry points, which are listed apart', () => {
    const { coverage } = snapshotOf(features, entryPoints);

    expect(coverage?.unassigned.count).toBe(1);
  });

  it('is no number when no Feature has entry points', () => {
    const { coverage } = snapshotOf({ billing: features.billing as InventedFeature }, []);

    expect(coverage).toMatchObject({ total: 0, unknownFeatures: ['billing'] });
    expect(coverage).not.toHaveProperty('percent');
  });
});

describe('the lines above the table of the inventory', () => {
  it('give the parts that were scanned and who confirmed the inventory', () => {
    const { coverage } = snapshotOf({ payments: { spec: 'approved' } }, []);

    expect(coverage).toMatchObject({
      scanned: 'src/Legacy',
      confirmedBy: 'Ion Radu, 2026-12-02',
    });
  });

  it('are read by the parser without a problem', () => {
    const snapshot = snapshotOf({ payments: { spec: 'approved' } }, []);

    expect(snapshot.problems).toEqual([]);
  });
});

describe('an inventory nobody confirmed', () => {
  const unconfirmed = (builder: ProjectBuilder) => builder.unconfirmedInventory();

  it('is used as it is, and the result of each Feature is provisional', () => {
    const snapshot = snapshotOf(
      {
        payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
        billing: { spec: 'approved', source: EXTRACTED },
        portal: { spec: 'approved' },
      },
      [{ name: 'GET /invoices', feature: 'payments' }],
      unconfirmed,
    );

    expect(contentOf(snapshot, 'payments')).toMatchObject({
      state: 'counted',
      covered: 1,
      percent: 100,
      provisional: true,
    });
    expect(contentOf(snapshot, 'billing')).toEqual({ state: 'unknown', provisional: true });
    expect(contentOf(snapshot, 'portal')).toEqual({ state: 'not-applicable', provisional: true });
  });

  it('makes the number of the project provisional, and has no confirmation to show', () => {
    const { coverage } = snapshotOf(
      { payments: { spec: 'approved' } },
      [{ name: 'GET /invoices', feature: 'payments' }],
      unconfirmed,
    );

    expect(coverage).toMatchObject({ provisional: true, gaps: 1 });
    expect(coverage).not.toHaveProperty('confirmedBy');
  });

  it('counts a Confirmed by line with no value as not confirmed', () => {
    const built = inventProject()
      .feature('payments', { spec: 'approved' })
      .inventory({ name: 'GET /invoices', feature: 'payments' })
      .build();
    const { inventory } = built.sources.specStore;
    if (inventory === undefined) throw new Error('The invented project has no inventory.');
    inventory.text = inventory.text.replace(
      'Confirmed by: Ion Radu, 2026-12-02',
      'Confirmed by:  ',
    );
    const snapshot = buildProjectSnapshot({ ...built, now });

    expect(contentOf(snapshot, 'payments')).toMatchObject({ provisional: true });
    expect(snapshot.coverage).toMatchObject({ provisional: true });
    expect(snapshot.coverage).not.toHaveProperty('confirmedBy');
  });

  it('is not provisional once a Confirmed by line is there', () => {
    const snapshot = snapshotOf({ payments: { spec: 'approved' } }, [
      { name: 'GET /invoices', feature: 'payments' },
    ]);

    expect(contentOf(snapshot, 'payments')).toMatchObject({ provisional: false });
    expect(snapshot.coverage?.provisional).toBe(false);
  });
});

describe('a project whose configuration names no inventory', () => {
  const snapshot = snapshotOf({
    payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
    billing: { spec: 'approved', source: EXTRACTED },
  });

  it('shows Not applicable for every Feature, extracted Spec or not: no coverage is attached', () => {
    expect(contentOf(snapshot, 'payments')).toBeUndefined();
    expect(contentOf(snapshot, 'billing')).toBeUndefined();
  });

  it('reports nothing for the project', () => {
    expect(snapshot.coverage).toBeUndefined();
    expect(snapshot.problems.filter(({ code }) => code.startsWith('coverage-'))).toEqual([]);
  });
});
