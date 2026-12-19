import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');
const mara = { name: 'Mara Dan', account: '712020:ffee' };

const snapshotOf = (project: ReturnType<ReturnType<typeof inventProject>['build']>) =>
  buildProjectSnapshot({ ...project, now });
const featureOf = (snapshot: ReturnType<typeof snapshotOf>, name: string) =>
  snapshot.features.find((feature) => feature.name === name);

describe('drift findings in detail: what a finding holds', () => {
  it('names the line that would clear it, for a Ticket and for a reason', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**' })
      .commit({ id: 'abcdef1234567', message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    const finding = featureOf(snapshotOf(project), 'payments')?.findings?.[0];

    expect(finding).toEqual({
      by: 'drift',
      content: expect.objectContaining({
        commit: 'abcdef1234567',
        files: ['src/payments/a.ts'],
        clear:
          'Add one line to the accepted-commits file: "abcdef1234567 payments.T<n>" to say which Ticket of payments the commit belongs to, or "abcdef1234567 none: <reason>" to say that it needs none.',
      }) as unknown,
    });
  });
});

describe('drift findings in detail: the Drift mark stays on its Feature', () => {
  const project = (withCommit: boolean) => {
    const builder = inventProject()
      .feature('customers', { spec: 'approved', area: 'src/customers/**' })
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        area: 'src/payments/**',
        dependsOn: ['customers@spec-approved'],
        tickets: [{}],
      });
    return (
      withCommit ? builder.commit({ message: 'Fix', paths: ['src/customers/a.ts'] }) : builder
    ).build();
  };

  it('does not pass to a Feature that depends on this one, and leaves its Feature status', () => {
    const clean = snapshotOf(project(false));
    const drifted = snapshotOf(project(true));

    expect(featureOf(drifted, 'customers')?.drift).toBe(true);
    expect(featureOf(drifted, 'payments')?.drift).toBe(false);
    expect(featureOf(drifted, 'payments')?.findings).toBeUndefined();
    expect(featureOf(drifted, 'payments')?.status).toBe(featureOf(clean, 'payments')?.status);
    expect(featureOf(drifted, 'payments')?.waitsFor).toEqual(
      featureOf(clean, 'payments')?.waitsFor,
    );
  });
});

describe('drift findings in detail: the owner of the Feature acts next', () => {
  it.each([
    ['a shipped-looking Feature that waits on nothing', { spec: 'approved' as const }],
    [
      'a Feature that waits on an agent',
      {
        spec: 'approved' as const,
        breakdown: 'approved' as const,
        tickets: [{}],
      },
    ],
  ])('counts %s as waiting on people, the owner first', (_name, feature) => {
    const project = inventProject()
      .feature('payments', { ...feature, owner: mara, area: 'src/payments/**' })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    const payments = featureOf(snapshotOf(project), 'payments');

    expect(payments?.actsNext.waitingOn).toBe('people');
    expect(payments?.actsNext.actors).toContainEqual({
      role: 'feature-owner',
      person: { name: 'Mara Dan', account: '712020:ffee' },
    });
    expect(payments?.actsNext.actors).not.toContainEqual({ role: 'agent' });
  });

  it('keeps who else acts next on the Feature', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{}], area: 'src/payments/**' })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    const actors = featureOf(snapshotOf(project), 'payments')?.actsNext.actors;

    expect(actors?.map(({ role }) => role)).toEqual(['breakdown-approver', 'feature-owner']);
  });

  it('counts the Feature among those that wait on people', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{}],
        area: 'src/payments/**',
      })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    expect(snapshotOf(project).waitingOn).toEqual({ people: 1, agents: 0, nothing: 0 });
  });

  it('leaves a Feature without a Drift mark as it was', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{}],
        area: 'src/payments/**',
      })
      .build();

    expect(featureOf(snapshotOf(project), 'payments')?.actsNext.waitingOn).toBe('agents');
  });
});

describe('drift findings in detail: an approved Spec without an Area', () => {
  it('is a finding on that Feature and gives it the Drift mark', () => {
    const project = inventProject().feature('payments', { spec: 'approved', area: null }).build();

    const payments = featureOf(snapshotOf(project), 'payments');

    expect(payments?.drift).toBe(true);
    expect(payments?.findings).toEqual([
      {
        by: 'drift',
        content: {
          kind: 'spec-without-area',
          spec: expect.stringContaining('https://') as string,
          clear:
            'Add an "Area:" line to the Spec of payments, with the path patterns of the code it owns, such as "Area: src/payments/**".',
        },
      },
    ]);
  });

  it.each([
    ['approved again after an edit', 'approved-again' as const],
    ['edited after it was approved', 'approved-then-edited' as const],
  ])('is a finding for a Spec that was %s', (_name, spec) => {
    const project = inventProject().feature('payments', { spec, area: null }).build();

    expect(featureOf(snapshotOf(project), 'payments')?.drift).toBe(true);
  });

  it('is no finding when the Spec has an Area', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**' })
      .build();

    expect(featureOf(snapshotOf(project), 'payments')?.findings).toBeUndefined();
  });

  it('counts a Spec with an Area that matches no file yet as having one', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/not-yet/**' })
      .build();

    expect(featureOf(snapshotOf(project), 'payments')?.drift).toBe(false);
  });
});

describe('drift findings in detail: an Area counts from the first approval of the Spec', () => {
  it.each([
    ['written', 'written' as const],
    ['submitted and not approved', 'submitted' as const],
  ])('gives no finding for a Spec that is %s', (_name, spec) => {
    const project = inventProject()
      .feature('payments', { spec, area: 'src/payments/**' })
      .feature('basket', { spec, area: null })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    const snapshot = snapshotOf(project);

    expect(snapshot.features.map(({ drift }) => drift)).toEqual([false, false]);
    expect(snapshot.driftedFeatures).toBe(0);
  });

  it('judges a commit against the Area of a Spec that was approved and edited since', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved-then-edited', area: 'src/payments/**' })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    expect(featureOf(snapshotOf(project), 'payments')?.drift).toBe(true);
  });
});

describe('drift findings in detail: an approved Spec that was edited', () => {
  it('is not a finding: the Feature goes back to Spec awaiting approval', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved-then-edited', area: 'src/payments/**' })
      .build();

    const payments = featureOf(snapshotOf(project), 'payments');

    expect(payments?.status).toBe('spec-awaiting-approval');
    expect(payments?.drift).toBe(false);
    expect(payments?.findings).toBeUndefined();
  });
});

describe('drift findings in detail: the snapshot counts the Drift marks', () => {
  it('says how many Features carry a Drift mark, and none for a Dropped Feature', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**' })
      .feature('basket', { spec: 'approved', area: null })
      .feature('shipping', { spec: 'approved', area: 'src/shipping/**' })
      .feature('returns', { dropped: true, spec: 'approved', area: null })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    expect(snapshotOf(project).driftedFeatures).toBe(2);
  });

  it('is zero when nothing drifted', () => {
    expect(snapshotOf(inventProject().build()).driftedFeatures).toBe(0);
  });

  it('puts the findings in the snapshot on every build, with no step between', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**' })
      .commit({ message: 'Fix', paths: ['src/payments/a.ts'] })
      .build();

    expect(snapshotOf(project).features[0]?.findings).toHaveLength(1);
    expect(snapshotOf(project).features[0]?.findings).toHaveLength(1);
  });
});
