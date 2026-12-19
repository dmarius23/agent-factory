import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A shop whose payments Feature owns src/payments and whose basket Feature owns src/basket. */
function shop() {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      area: 'src/payments/**, db/migrations/*payment*',
      tickets: [{ title: 'Pay by card' }],
    })
    .feature('basket', { spec: 'approved', area: 'src/basket/**', tickets: [{}] });
}

const featureOf = (project: ReturnType<ReturnType<typeof shop>['build']>, name: string) =>
  buildProjectSnapshot({ ...project, now }).features.find((feature) => feature.name === name);

describe('drift: a commit on the default branch against the Area of a Feature', () => {
  it('gives no finding when the commit cites a Ticket of the Feature', () => {
    const project = shop()
      .commit({ message: 'payments.T1 Pay by card', paths: ['src/payments/pay.ts'] })
      .build();

    const payments = featureOf(project, 'payments');

    expect(payments?.findings).toBeUndefined();
    expect(payments?.drift).toBe(false);
  });

  it('gives a finding on the Feature when the commit cites no Ticket', () => {
    const project = shop()
      .commit({
        message: 'Fix rounding of card fees',
        paths: ['src/payments/fees.ts', 'src/payments/fees.test.ts', 'README.md'],
        author: 'Ion Radu',
        date: '2026-12-10T08:00:00Z',
      })
      .build();

    const payments = featureOf(project, 'payments');

    expect(payments?.findings).toEqual([
      {
        by: 'drift',
        content: {
          commit: expect.stringMatching(/^[0-9a-f]{7,}$/) as string,
          message: 'Fix rounding of card fees',
          author: 'Ion Radu',
          date: '2026-12-10T08:00:00Z',
          files: ['src/payments/fees.ts', 'src/payments/fees.test.ts'],
          link: expect.stringContaining('https://github.com/acme/shop/commit/') as string,
          clear: expect.stringContaining('payments.T<n>') as string,
        },
      },
    ]);
    expect(payments?.drift).toBe(true);
  });

  it('matches a path against the patterns of the Area, whatever the directory depth', () => {
    const project = shop()
      .commit({ message: 'Rename column', paths: ['db/migrations/0004_payment_ref.sql'] })
      .commit({ message: 'Deep file', paths: ['src/payments/cards/visa/3ds.ts'] })
      .build();

    expect(featureOf(project, 'payments')?.findings).toHaveLength(2);
  });

  it('gives no finding when the commit touches no Area', () => {
    const project = shop()
      .commit({ message: 'Update the readme', paths: ['README.md', 'src/paymentsx/a.ts'] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features.map((feature) => feature.drift)).toEqual([false, false]);
    expect(snapshot.features.map((feature) => feature.findings)).toEqual([undefined, undefined]);
  });

  it('judges a commit that cites a Ticket of another Feature as citing none', () => {
    const project = shop()
      .commit({ message: 'basket.T1 Empty basket', paths: ['src/payments/pay.ts'] })
      .build();

    expect(featureOf(project, 'payments')?.drift).toBe(true);
  });

  it('leaves out a commit that is not on the default branch', () => {
    const project = shop()
      .commit({ message: 'Try', paths: ['src/payments/pay.ts'], onDefaultBranch: false })
      .build();

    expect(featureOf(project, 'payments')?.drift).toBe(false);
  });

  it('accepts an Area that matches no file yet', () => {
    const project = inventProject()
      .feature('loyalty', { spec: 'approved', area: 'src/loyalty/**' })
      .commit({ message: 'Fix', paths: ['src/payments/pay.ts'] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features[0]?.drift).toBe(false);
    expect(snapshot.problems).toEqual([]);
  });

  it('does not change the Feature status', () => {
    const clean = featureOf(shop().build(), 'payments');
    const drifted = featureOf(
      shop()
        .commit({ message: 'Fix', paths: ['src/payments/pay.ts'] })
        .build(),
      'payments',
    );

    expect(drifted?.status).toBe('breakdown-awaiting-approval');
    expect(drifted?.status).toBe(clean?.status);
  });

  it('is worked out again on every build and kept nowhere', () => {
    const project = shop()
      .commit({ message: 'Fix', paths: ['src/payments/pay.ts'] })
      .build();
    const first = buildProjectSnapshot({ ...project, now });

    project.sources.code.commits.pop();
    const second = buildProjectSnapshot({ ...project, now });

    expect(first.features[0]?.drift).toBe(true);
    expect(second.features[0]?.drift).toBe(false);
  });

  it('reads the Area from a row of a header table too', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved' })
      .commit({ message: 'Fix', paths: ['src/payments/pay.ts'] })
      .build();
    const [spec] = project.sources.specStore.specs;
    if (spec === undefined) throw new Error('no Spec');
    spec.text = `| Feature | payments |\n| --- | --- |\n| Area | src/payments/** |\n\n${spec.text}`;

    expect(featureOf(project, 'payments')?.drift).toBe(true);
  });
});
