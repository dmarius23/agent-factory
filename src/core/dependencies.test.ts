import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { Feature, InventedFeature, InventedProject, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

function snapshotOf(project: InventedProject): ProjectSnapshot {
  return buildProjectSnapshot({ ...project, now });
}

/** The Feature `invoices`, which depends on `payments` as written, in a project where `payments` is as given. */
function invoicesWhenPayments(dependsOn: string, payments: InventedFeature): Feature {
  const snapshot = snapshotOf(
    inventProject()
      .feature('payments', payments)
      .feature('invoices', { spec: 'submitted', dependsOn: [dependsOn] })
      .build(),
  );
  return snapshot.features.find((feature) => feature.name === 'invoices') as Feature;
}

const shippedTickets = [{ work: ['commit-on-default-branch' as const] }];

describe('when a stage of a Feature is reached', () => {
  it.each<{ payments: string; feature: InventedFeature; stage: string; blocked: boolean }>([
    { payments: 'no Spec', feature: {}, stage: 'spec-approved', blocked: true },
    {
      payments: 'a Spec never submitted',
      feature: { spec: 'written' },
      stage: 'spec-approved',
      blocked: true,
    },
    {
      payments: 'a submitted Spec',
      feature: { spec: 'submitted' },
      stage: 'spec-approved',
      blocked: true,
    },
    {
      payments: 'an approved Spec',
      feature: { spec: 'approved' },
      stage: 'spec-approved',
      blocked: false,
    },
    {
      payments: 'an approved Spec',
      feature: { spec: 'approved' },
      stage: 'breakdown-approved',
      blocked: true,
    },
    {
      payments: 'an approved Spec',
      feature: { spec: 'approved' },
      stage: 'shipped',
      blocked: true,
    },
    {
      payments: 'an approved Spec and breakdown',
      feature: { spec: 'approved', breakdown: 'approved', tickets: [{}] },
      stage: 'breakdown-approved',
      blocked: false,
    },
    {
      payments: 'an approved Spec and breakdown, one Ticket open',
      feature: { spec: 'approved', breakdown: 'approved', tickets: [{}] },
      stage: 'shipped',
      blocked: true,
    },
    {
      payments: 'an approved Spec and breakdown, every Ticket done',
      feature: { spec: 'approved', breakdown: 'approved', tickets: shippedTickets },
      stage: 'shipped',
      blocked: false,
    },
    {
      payments: 'a Spec approved again after an edit',
      feature: { spec: 'approved-again' },
      stage: 'spec-approved',
      blocked: false,
    },
  ])('$payments, stage $stage: Blocked is $blocked', ({ feature, stage, blocked }) => {
    expect(invoicesWhenPayments(`payments@${stage}`, feature).blocked).toBe(blocked);
  });

  it.each(['spec-approved', 'breakdown-approved', 'shipped'])(
    'blocks again a Feature that depends on an approved Spec that was edited, at stage %s',
    (stage) => {
      const invoices = invoicesWhenPayments(`payments@${stage}`, {
        spec: 'approved-then-edited',
        breakdown: 'approved',
        tickets: shippedTickets,
      });

      expect(invoices.blocked).toBe(true);
    },
  );
});

describe('a Feature that is Blocked', () => {
  it('still shows its own Feature status', () => {
    const invoices = invoicesWhenPayments('payments@spec-approved', {});

    expect([invoices.blocked, invoices.status]).toEqual([true, 'spec-awaiting-approval']);
  });

  it('is not Blocked when it depends on nothing', () => {
    const snapshot = snapshotOf(inventProject().feature('payments', { spec: 'approved' }).build());

    expect(snapshot.features[0]).toMatchObject({ blocked: false, waitsFor: [], waitedForBy: [] });
  });
});

describe('what a Feature waits for', () => {
  it('names the Feature, the stage needed and the status of that Feature', () => {
    const invoices = invoicesWhenPayments('payments@breakdown-approved', { spec: 'approved' });

    expect(invoices.waitsFor).toMatchObject([
      { feature: 'payments', stage: 'breakdown-approved', status: 'breakdown-awaiting-approval' },
    ]);
  });

  it('lists only the dependencies that are not met, in the order they are written', () => {
    const snapshot = snapshotOf(
      inventProject()
        .feature('customers', { spec: 'approved' })
        .feature('payments', { spec: 'submitted' })
        .feature('shipping', { spec: 'written' })
        .feature('invoices', {
          dependsOn: ['shipping@shipped, customers@spec-approved', 'payments@spec-approved'],
        })
        .build(),
    );

    expect(snapshot.features[3]?.waitsFor).toMatchObject([
      { feature: 'shipping', stage: 'shipped', status: 'spec-in-progress' },
      { feature: 'payments', stage: 'spec-approved', status: 'spec-awaiting-approval' },
    ]);
  });

  it('is empty once the stage is reached', () => {
    const invoices = invoicesWhenPayments('payments@spec-approved', { spec: 'approved' });

    expect(invoices.waitsFor).toEqual([]);
  });
});

describe('the Features that wait for a Feature', () => {
  it('are listed on it, in the order of the Tracker, and left out once their stage is reached', () => {
    const snapshot = snapshotOf(
      inventProject()
        .feature('payments', { spec: 'approved' })
        .feature('invoices', { dependsOn: ['payments@breakdown-approved'] })
        .feature('refunds', { dependsOn: ['payments@spec-approved'] })
        .feature('reports', { dependsOn: ['payments@shipped'] })
        .build(),
    );

    expect(snapshot.features[0]?.waitedForBy).toEqual(['invoices', 'reports']);
  });
});

describe('a dependency on a Feature that cannot be waited for', () => {
  it('on an unknown Feature is a problem, and the Feature is Blocked', () => {
    const snapshot = snapshotOf(
      inventProject()
        .feature('invoices', { dependsOn: ['paymnets@spec-approved'] })
        .build(),
    );

    expect(snapshot.features[0]?.blocked).toBe(true);
    expect(snapshot.problems).toEqual([
      {
        code: 'dependency-on-unknown-feature',
        severity: 'error',
        artifact: 'invoices',
        message:
          'Feature "invoices" depends on "paymnets", which is not a Feature of the project. Correct the short name in the "Depends on:" line of the record of "invoices", or remove the line.',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    ]);
  });

  it('on a Dropped Feature is a problem, and the Feature is Blocked', () => {
    const snapshot = snapshotOf(
      inventProject()
        .feature('vouchers', { dropped: true, spec: 'approved' })
        .feature('invoices', { dependsOn: ['vouchers@spec-approved'] })
        .build(),
    );

    expect(snapshot.features[0]?.blocked).toBe(true);
    expect(snapshot.problems).toEqual([
      {
        code: 'dependency-on-dropped-feature',
        severity: 'error',
        artifact: 'invoices',
        message:
          'Feature "invoices" depends on "vouchers", which was dropped in the Tracker, so it will never reach the stage. Remove the "Depends on:" line for "vouchers" from the record of "invoices", or depend on the Feature that replaces it.',
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    ]);
  });
});

describe('Features that depend on each other in a circle', () => {
  const circle = (): ProjectSnapshot =>
    snapshotOf(
      inventProject()
        .feature('payments', { spec: 'approved', dependsOn: ['customers@spec-approved'] })
        .feature('customers', { spec: 'approved', dependsOn: ['invoices@spec-approved'] })
        .feature('invoices', { spec: 'approved', dependsOn: ['payments@spec-approved'] })
        .feature('shipping', { spec: 'approved', dependsOn: ['payments@spec-approved'] })
        .build(),
    );

  it('are reported as one problem that lists the whole circle', () => {
    expect(circle().problems).toEqual([
      {
        code: 'dependency-circle',
        severity: 'error',
        artifact: 'payments',
        message:
          'Features "payments", "customers" and "invoices" depend on each other in a circle, so none of them can go on. Remove one "Depends on:" line between them to break the circle.',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    ]);
  });

  it('count as Blocked, and a Feature that only depends on the circle does not', () => {
    expect(circle().features.map(({ name, blocked }) => [name, blocked])).toEqual([
      ['payments', true],
      ['customers', true],
      ['invoices', true],
      ['shipping', false],
    ]);
  });

  it('are reported once for two Features', () => {
    const snapshot = snapshotOf(
      inventProject()
        .feature('payments', { dependsOn: ['invoices@shipped'] })
        .feature('invoices', { dependsOn: ['payments@shipped'] })
        .build(),
    );

    expect(snapshot.problems.map(({ code }) => code)).toEqual(['dependency-circle']);
  });
});

describe('the dependencies a Feature is drawn with', () => {
  it.each<{ case: string; payments: InventedFeature | null; dependsOn: string; met: string }>([
    {
      case: 'a stage that is reached',
      payments: { spec: 'approved' },
      dependsOn: 'payments@spec-approved',
      met: 'met',
    },
    {
      case: 'a stage that is not reached',
      payments: {},
      dependsOn: 'payments@spec-approved',
      met: 'unmet',
    },
    {
      case: 'a Feature that is not in the project',
      payments: null,
      dependsOn: 'ghost@shipped',
      met: 'unmet',
    },
  ])('lists $case with its stage and whether it is met', ({ payments, dependsOn, met }) => {
    const snapshot = snapshotOf(
      (payments === null ? inventProject() : inventProject().feature('payments', payments))
        .feature('invoices', { spec: 'submitted', dependsOn: [dependsOn] })
        .build(),
    );
    const invoices = snapshot.features.find((f) => f.name === 'invoices') as Feature;

    const [feature, stage] = dependsOn.split('@');
    expect(invoices.dependsOn).toEqual([{ feature, stage, met }]);
  });

  it('is empty for a Feature that depends on nothing', () => {
    const snapshot = snapshotOf(inventProject().feature('payments', {}).build());

    expect(snapshot.features[0]?.dependsOn).toEqual([]);
  });
});
