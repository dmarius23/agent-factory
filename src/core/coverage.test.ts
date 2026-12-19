import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedEntryPoint, InventedFeature } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The coverage the snapshot holds for a Feature. */
function coverageOf(
  feature: string,
  entryPoints: InventedEntryPoint[],
  features: Record<string, InventedFeature>,
) {
  let builder = inventProject();
  for (const [name, invented] of Object.entries(features))
    builder = builder.feature(name, invented);
  const snapshot = buildProjectSnapshot({ ...builder.inventory(...entryPoints).build(), now });
  return snapshot.features.find(({ name }) => name === feature)?.findings;
}

const PAYMENTS = (tracesTo?: string[]): InventedFeature => ({
  spec: 'approved',
  userStories: (tracesTo ?? []).map((line) => ({ tracesTo: line })),
});

describe('coverage of the entry points of a Feature', () => {
  it('shows an entry point that an approved User story traces to as Covered', () => {
    const findings = coverageOf('payments', [{ name: 'GET /invoices', feature: 'payments' }], {
      payments: PAYMENTS(['legacy:GET /invoices']),
    });

    expect(findings).toEqual([
      {
        by: 'coverage',
        content: {
          covered: 1,
          gaps: 0,
          total: 1,
          entryPoints: [{ name: 'GET /invoices', state: 'covered' }],
        },
      },
    ]);
  });

  it('shows an entry point that no User story traces to as a Gap', () => {
    const findings = coverageOf('payments', [{ name: 'GET /invoices', feature: 'payments' }], {
      payments: PAYMENTS(),
    });

    expect(findings).toEqual([
      {
        by: 'coverage',
        content: {
          covered: 0,
          gaps: 1,
          total: 1,
          entryPoints: [{ name: 'GET /invoices', state: 'gap' }],
        },
      },
    ]);
  });

  it('shows an entry point that only a Spec that is not approved traces to as a Gap', () => {
    const findings = coverageOf('payments', [{ name: 'GET /invoices', feature: 'payments' }], {
      payments: { spec: 'submitted', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
    });

    expect(findings?.[0]?.content).toMatchObject({ covered: 0, gaps: 1, total: 1 });
  });

  it('lets one User story cover several entry points', () => {
    const findings = coverageOf(
      'payments',
      [
        { name: 'GET /invoices', feature: 'payments' },
        { name: 'POST /invoices', feature: 'payments' },
      ],
      { payments: PAYMENTS(['legacy:GET /invoices, legacy:POST /invoices']) },
    );

    expect(findings?.[0]?.content).toMatchObject({ covered: 2, gaps: 0, total: 2 });
  });

  it('lets several User stories cover one entry point', () => {
    const findings = coverageOf('payments', [{ name: 'GET /invoices', feature: 'payments' }], {
      payments: PAYMENTS(['legacy:GET /invoices', 'legacy:GET /invoices']),
    });

    expect(findings?.[0]?.content).toMatchObject({ covered: 1, gaps: 0, total: 1 });
  });

  it.each([
    ['spaces at both ends are removed', '  GET /invoices ', true],
    ['the case counts', 'get /invoices', false],
    ['a different word counts', 'GET /invoice', false],
  ])('compares names exactly: %s', (_why, inventoryName, covered) => {
    const findings = coverageOf('payments', [{ name: inventoryName, feature: 'payments' }], {
      payments: PAYMENTS(['legacy:GET /invoices']),
    });

    expect(findings?.[0]?.content).toMatchObject(
      covered ? { covered: 1, gaps: 0 } : { covered: 0, gaps: 1 },
    );
  });

  it('counts the entry points of each Feature apart, and leaves out those of no Feature', () => {
    const entryPoints = [
      { name: 'GET /invoices', feature: 'payments' },
      { name: 'GET /customers', feature: 'customers' },
      { name: 'GET /customers/export', feature: 'customers' },
      { name: 'NightlyBilling job' },
    ];
    const features = { payments: PAYMENTS(['legacy:GET /invoices']), customers: PAYMENTS() };

    expect(coverageOf('payments', entryPoints, features)?.[0]?.content).toMatchObject({
      covered: 1,
      gaps: 0,
      total: 1,
    });
    expect(coverageOf('customers', entryPoints, features)?.[0]?.content).toMatchObject({
      covered: 0,
      gaps: 2,
      total: 2,
    });
  });

  it('closes a gap by itself when a User story is approved that traces to the entry point', () => {
    const entryPoints = [{ name: 'GET /invoices', feature: 'payments' }];
    const before = coverageOf('payments', entryPoints, {
      payments: { spec: 'submitted', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
    });
    const after = coverageOf('payments', entryPoints, {
      payments: { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoices' }] },
    });

    expect(before?.[0]?.content).toMatchObject({ gaps: 1 });
    expect(after?.[0]?.content).toMatchObject({ gaps: 0, covered: 1 });
  });

  it('leaves a Feature without entry points with no coverage', () => {
    expect(coverageOf('payments', [], { payments: PAYMENTS() })).toBeUndefined();
  });

  it('shows no coverage anywhere in a project without an inventory', () => {
    const snapshot = buildProjectSnapshot({
      ...inventProject()
        .feature('payments', PAYMENTS(['legacy:GET /invoices']))
        .build(),
      now,
    });

    expect(snapshot.features[0]?.findings).toBeUndefined();
  });

  it('does not change the Feature status, add a problem or block anything because of a gap', () => {
    const withoutInventory = inventProject().feature('payments', PAYMENTS()).build();
    const withGap = inventProject()
      .feature('payments', PAYMENTS())
      .inventory({ name: 'GET /invoices', feature: 'payments' })
      .build();

    const plain = buildProjectSnapshot({ ...withoutInventory, now });
    const gapped = buildProjectSnapshot({ ...withGap, now });

    expect(gapped.features[0]?.status).toBe(plain.features[0]?.status);
    expect(gapped.features[0]?.actsNext).toEqual(plain.features[0]?.actsNext);
    expect(gapped.problems).toEqual(plain.problems);
  });

  it('keeps the findings that callers pass in, before the coverage', () => {
    const project = inventProject()
      .feature('payments', PAYMENTS())
      .inventory({ name: 'GET /invoices', feature: 'payments' })
      .build();
    const snapshot = buildProjectSnapshot({
      ...project,
      now,
      findings: [{ feature: 'payments', by: 'drift', content: 'x' }],
    });

    expect(snapshot.features[0]?.findings?.map(({ by }) => by)).toEqual(['drift', 'coverage']);
  });
});
