import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A shop whose payments Feature owns src/payments and whose basket Feature owns src/basket and src/shared. */
function shop() {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      area: 'src/payments/**, src/shared/**',
      tickets: [{ title: 'Pay by card' }, { title: 'Refund', status: "Won't do" }],
    })
    .feature('basket', {
      spec: 'approved',
      area: 'src/basket/**, src/shared/**',
      tickets: [{ title: 'Empty basket' }],
    });
}

type Built = ReturnType<ReturnType<typeof shop>['build']>;
const snapshotOf = (project: Built) => buildProjectSnapshot({ ...project, now });
const driftOf = (project: Built) =>
  Object.fromEntries(snapshotOf(project).features.map((feature) => [feature.name, feature.drift]));

describe('the commit rule: which commits are judged', () => {
  it('judges only the commits after the baseline', () => {
    const project = shop()
      .commit({ id: 'aaaaaaa1', message: 'Old fix', paths: ['src/payments/old.ts'] })
      .commit({ id: 'aaaaaaa2', message: 'Baseline fix', paths: ['src/payments/base.ts'] })
      .commit({ id: 'aaaaaaa3', message: 'New fix', paths: ['src/payments/new.ts'] })
      .driftSince('aaaaaaa2')
      .build();

    const payments = snapshotOf(project).features.find(({ name }) => name === 'payments');

    expect(
      payments?.findings?.map(({ content }) => (content as { commit: string }).commit),
    ).toEqual(['aaaaaaa3']);
  });

  it('takes the baseline by its first seven characters', () => {
    const project = shop()
      .commit({ id: 'bbbbbbb1ffff', message: 'Old fix', paths: ['src/payments/old.ts'] })
      .commit({ id: 'bbbbbbb2ffff', message: 'New fix', paths: ['src/payments/new.ts'] })
      .driftSince('bbbbbbb1')
      .build();

    expect(driftOf(project)).toEqual({ payments: true, basket: false });
    expect(snapshotOf(project).features[0]?.findings).toHaveLength(1);
  });

  it('judges the commits of every Feature the same way before and after the baseline', () => {
    const project = shop()
      .commit({ id: 'ccccccc1', message: 'Old fix', paths: ['src/payments/old.ts'] })
      .driftSince('ccccccc1')
      .build();

    expect(driftOf(project)).toEqual({ payments: false, basket: false });
  });
});

describe('the commit rule: the baseline', () => {
  it('judges nothing and reports one warning when the code does not list the baseline', () => {
    const project = shop()
      .commit({ id: 'ddddddd1', message: 'Old fix', paths: ['src/payments/old.ts'] })
      .commit({ id: 'ddddddd2', message: 'New fix', paths: ['src/basket/new.ts'] })
      .driftSince('eeeeeee1')
      .build();

    const snapshot = snapshotOf(project);

    expect(driftOf(project)).toEqual({ payments: false, basket: false });
    expect(snapshot.exemptCommits).toEqual([]);
    expect(snapshot.problems.filter(({ code }) => code === 'drift-baseline-not-found')).toEqual([
      {
        code: 'drift-baseline-not-found',
        severity: 'warning',
        artifact: 'project',
        message: expect.stringContaining('Baseline commit not found: eeeeeee1') as string,
        link: 'https://github.com/acme/shop',
      },
    ]);
  });
});

describe('the commit rule: exempt types of the drift file', () => {
  it.each([
    ['docs: describe refunds', ['docs'], false],
    ['docs: describe refunds', undefined, true],
    ['chore: bump dependencies', ['docs'], true],
    ['chore: bump dependencies', undefined, false],
  ])('judges "%s" with the exempt types %j: a finding is %s', (message, types, finding) => {
    const builder = shop().commit({ message, paths: ['src/payments/a.ts'] });
    if (types !== undefined) builder.exemptTypes(...types);

    expect(driftOf(builder.build())).toEqual({ payments: finding, basket: false });
  });
});

describe('the commit rule: exempt commits', () => {
  it('exempts a merge commit', () => {
    const project = shop()
      .commit({ message: 'Merge pull request #4', paths: ['src/payments/a.ts'], merge: true })
      .build();

    expect(driftOf(project)).toEqual({ payments: false, basket: false });
    expect(snapshotOf(project).exemptCommits).toEqual([
      expect.objectContaining({ message: 'Merge pull request #4', reason: 'merge' }),
    ]);
  });

  it.each([
    ['chore: bump dependencies'],
    ['ci: cache npm'],
    ['build(deps): upgrade vitest'],
    ['style!: reformat'],
  ])('exempts the commit "%s" by its type', (message) => {
    const project = shop()
      .commit({ message, paths: ['src/payments/a.ts'] })
      .build();

    expect(driftOf(project)).toEqual({ payments: false, basket: false });
    expect(snapshotOf(project).exemptCommits).toEqual([
      expect.objectContaining({ message, reason: 'type' }),
    ]);
  });

  it.each([['fix: rounding'], ['feat(cards): add 3-D Secure'], ['chores: not a type']])(
    'does not exempt the commit "%s"',
    (message) => {
      const project = shop()
        .commit({ message, paths: ['src/payments/a.ts'] })
        .build();

      expect(driftOf(project)).toEqual({ payments: true, basket: false });
      expect(snapshotOf(project).exemptCommits).toEqual([]);
    },
  );

  it('exempts a commit that touches no Area and lists it apart', () => {
    const project = shop()
      .commit({ message: 'Fix the readme', paths: ['README.md'] })
      .build();

    expect(snapshotOf(project).exemptCommits).toEqual([
      expect.objectContaining({ message: 'Fix the readme', reason: 'outside-areas' }),
    ]);
  });

  it('lists with the exempt commit its link, author and date', () => {
    const project = shop()
      .commit({
        id: 'ddddddd1',
        message: 'chore: tidy',
        paths: ['src/payments/a.ts'],
        author: 'Ana Pop',
        date: '2026-12-11T10:00:00Z',
      })
      .build();

    expect(snapshotOf(project).exemptCommits).toEqual([
      {
        commit: 'ddddddd1',
        message: 'chore: tidy',
        reason: 'type',
        author: 'Ana Pop',
        date: '2026-12-11T10:00:00Z',
        link: 'https://github.com/acme/shop/commit/ddddddd1',
      },
    ]);
  });

  it('does not list a traced commit or a commit with a finding as exempt', () => {
    const project = shop()
      .commit({ message: 'payments.T1 Pay', paths: ['src/payments/a.ts'] })
      .commit({ message: 'Fix', paths: ['src/payments/b.ts'] })
      .build();

    expect(snapshotOf(project).exemptCommits).toEqual([]);
  });

  it('leaves out of the exempt commits those that are not on the default branch', () => {
    const project = shop()
      .commit({ message: 'chore: x', paths: ['src/payments/a.ts'], onDefaultBranch: false })
      .build();

    expect(snapshotOf(project).exemptCommits).toEqual([]);
  });
});

describe('the commit rule: citations', () => {
  it('counts a citation in the commit message', () => {
    const project = shop()
      .commit({ message: 'payments.T1 Pay by card', paths: ['src/payments/a.ts'] })
      .build();

    expect(driftOf(project).payments).toBe(false);
  });

  it('counts a citation in the title of the pull request that produced the commit', () => {
    const project = shop()
      .commit({
        message: 'Fix rounding',
        paths: ['src/payments/a.ts'],
        pullRequest: { title: 'payments.T1 Pay by card', branch: 'fix-rounding' },
      })
      .build();

    expect(driftOf(project).payments).toBe(false);
  });

  it('counts a citation in the branch name of the pull request that produced the commit', () => {
    const project = shop()
      .commit({
        message: 'Fix rounding',
        paths: ['src/payments/a.ts'],
        pullRequest: { title: 'Fix rounding', branch: 'payments.T1-fix-rounding' },
      })
      .build();

    expect(driftOf(project).payments).toBe(false);
  });

  it('gives a finding when neither the commit nor its pull request cites a Ticket', () => {
    const project = shop()
      .commit({
        message: 'Fix rounding',
        paths: ['src/payments/a.ts'],
        pullRequest: { title: 'Fix rounding', branch: 'fix-rounding' },
      })
      .build();

    expect(driftOf(project).payments).toBe(true);
  });

  it('does not count a citation of a Ticket of another Feature', () => {
    const project = shop()
      .commit({
        message: 'Fix rounding',
        paths: ['src/payments/a.ts'],
        pullRequest: { title: 'basket.T1 Empty basket', branch: 'x' },
      })
      .build();

    expect(driftOf(project)).toEqual({ payments: true, basket: false });
  });

  it('counts a citation of a Ticket that does not exist as no citation', () => {
    const project = shop()
      .commit({ message: 'payments.T9 Pay', paths: ['src/payments/a.ts'] })
      .build();

    expect(driftOf(project).payments).toBe(true);
  });

  it('counts a citation of a Ticket closed as wontfix', () => {
    const project = shop()
      .commit({ message: 'payments.T2 Refund', paths: ['src/payments/a.ts'] })
      .build();

    expect(driftOf(project).payments).toBe(false);
  });
});

describe('the commit rule: a commit that touches the Areas of two Features', () => {
  it('needs a Ticket of each Feature and gives a finding on the Feature whose Ticket is missing', () => {
    const project = shop()
      .commit({
        message: 'basket.T1 Empty basket',
        paths: ['src/basket/a.ts', 'src/payments/b.ts'],
      })
      .build();

    expect(driftOf(project)).toEqual({ payments: true, basket: false });
  });

  it('is traced for both Features when it cites a Ticket of each', () => {
    const project = shop()
      .commit({
        message: 'payments.T1 and basket.T1 share code',
        paths: ['src/basket/a.ts', 'src/payments/b.ts'],
      })
      .build();

    expect(driftOf(project)).toEqual({ payments: false, basket: false });
  });

  it('counts a file in the Areas of two Features for both', () => {
    const project = shop()
      .commit({ message: 'Fix', paths: ['src/shared/util.ts'] })
      .build();

    const features = snapshotOf(project).features;

    expect(features.map(({ name, findings }) => [name, findings?.length])).toEqual([
      ['payments', 1],
      ['basket', 1],
    ]);
  });
});
