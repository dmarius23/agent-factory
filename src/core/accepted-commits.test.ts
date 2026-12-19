import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A shop whose payments and basket Features both own src/shared. */
function shop() {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      area: 'src/payments/**, src/shared/**',
      tickets: [{ title: 'Pay by card' }],
    })
    .feature('basket', {
      spec: 'approved',
      area: 'src/basket/**, src/shared/**',
      tickets: [{ title: 'Empty basket' }],
    });
}

type Built = ReturnType<ReturnType<typeof shop>['build']>;
const snapshotOf = (project: Built) => buildProjectSnapshot({ ...project, now });
const featureOf = (project: Built, name: string) =>
  snapshotOf(project).features.find((feature) => feature.name === name);

const COMMIT_LINK = 'https://github.com/acme/shop/commit/';

describe('accepted commits: a commit accepted with a Ticket', () => {
  const fix = { id: 'aaaaaaa1b2c3', message: 'Fix card fees', paths: ['src/payments/fees.ts'] };

  it('gives no finding and shows the accepted commit with its Ticket', () => {
    const project = shop().commit(fix).acceptedCommits('aaaaaaa1b2c3 payments.T1\n').build();

    const payments = featureOf(project, 'payments');

    expect(payments?.findings).toBeUndefined();
    expect(payments?.drift).toBe(false);
    expect(payments?.acceptedCommits).toEqual([
      {
        commit: 'aaaaaaa1b2c3',
        message: 'Fix card fees',
        author: 'Ion Radu',
        date: '2026-12-10T08:00:00Z',
        ticket: 'payments.T1',
        link: `${COMMIT_LINK}aaaaaaa1b2c3`,
      },
    ]);
  });

  it('is found by the first seven characters of the commit', () => {
    const project = shop().commit(fix).acceptedCommits('aaaaaaa payments.T1').build();

    expect(featureOf(project, 'payments')?.drift).toBe(false);
    expect(snapshotOf(project).problems).toEqual([]);
  });

  it('puts the commit in the trace of the Ticket, like a commit that cites it', () => {
    const project = shop().commit(fix).acceptedCommits('aaaaaaa payments.T1').build();

    const [ticket] = featureOf(project, 'payments')?.tickets ?? [];

    expect(ticket?.commits).toEqual([
      {
        message: 'Fix card fees',
        onDefaultBranch: true,
        tickets: ['payments.T1'],
        link: `${COMMIT_LINK}aaaaaaa1b2c3`,
      },
    ]);
  });

  it('still gives a finding on the other Feature when the commit touches two Areas', () => {
    const project = shop()
      .commit({ id: 'bbbbbbb1', message: 'Round shared totals', paths: ['src/shared/total.ts'] })
      .acceptedCommits('bbbbbbb1 payments.T1')
      .build();

    const snapshot = snapshotOf(project);
    const basket = snapshot.features.find(({ name }) => name === 'basket');
    const payments = snapshot.features.find(({ name }) => name === 'payments');

    expect(payments?.drift).toBe(false);
    expect(basket?.drift).toBe(true);
    expect(basket?.findings).toHaveLength(1);
    expect(basket?.acceptedCommits).toBeUndefined();
  });
});

describe('accepted commits: a commit accepted with a reason', () => {
  const project = () =>
    shop()
      .commit({ id: 'ccccccc1', message: 'Hotfix shared total', paths: ['src/shared/total.ts'] })
      .acceptedCommits('ccccccc1 none: Emergency fix, reviewed in the incident call')
      .build();

  it('gives no finding for any Feature', () => {
    const snapshot = snapshotOf(project());

    expect(snapshot.features.map(({ drift }) => drift)).toEqual([false, false]);
    expect(snapshot.features.map(({ findings }) => findings)).toEqual([undefined, undefined]);
  });

  it('shows the reason on every Feature whose Area the commit touches', () => {
    const accepted = snapshotOf(project()).features.map(({ acceptedCommits }) => acceptedCommits);

    const expected = [
      {
        commit: 'ccccccc1',
        message: 'Hotfix shared total',
        author: 'Ion Radu',
        date: '2026-12-10T08:00:00Z',
        reason: 'Emergency fix, reviewed in the incident call',
        link: `${COMMIT_LINK}ccccccc1`,
      },
    ];
    expect(accepted).toEqual([expected, expected]);
  });

  it('puts the commit in the trace of no Ticket', () => {
    const tickets = snapshotOf(project()).features.flatMap(({ tickets: of }) => of);

    expect(tickets.map(({ commits }) => commits)).toEqual([[], []]);
  });
});

describe('accepted commits: lines that cannot be used', () => {
  const problemsOf = (acceptedCommits: string) =>
    snapshotOf(
      shop()
        .commit({ id: 'ddddddd1', message: 'Fix fees', paths: ['src/payments/fees.ts'] })
        .commit({ id: 'ddddddd2', message: 'Fix totals', paths: ['src/payments/totals.ts'] })
        .acceptedCommits(acceptedCommits)
        .build(),
    ).problems.map((problem) => ({
      code: problem.code,
      severity: problem.severity,
      ...('artifact' in problem ? { artifact: problem.artifact } : {}),
    }));

  it.each([
    [
      'an unknown commit',
      'eeeeeee9 payments.T1',
      [{ code: 'accepted-commit-unknown-commit', severity: 'warning', artifact: 'eeeeeee9' }],
    ],
    [
      'a prefix that fits two commits',
      'ddddddd payments.T1',
      [{ code: 'accepted-commit-ambiguous-commit', severity: 'warning', artifact: 'ddddddd' }],
    ],
    [
      'an unknown Ticket',
      'ddddddd1 payments.T9',
      [{ code: 'accepted-commit-unknown-ticket', severity: 'warning', artifact: 'payments.T9' }],
    ],
    [
      'a form that cannot be read',
      'ddddddd1 pays it',
      [{ code: 'accepted-commit-unreadable', severity: 'warning' }],
    ],
  ])('reports %s', (_why, line, expected) => {
    expect(problemsOf(line)).toEqual(
      expected.map((problem) => expect.objectContaining(problem) as unknown),
    );
  });

  it('clears nothing for a line that is reported', () => {
    const project = shop()
      .commit({ id: 'ddddddd1', message: 'Fix fees', paths: ['src/payments/fees.ts'] })
      .acceptedCommits('ddddddd1 payments.T9')
      .build();

    expect(featureOf(project, 'payments')?.drift).toBe(true);
    expect(featureOf(project, 'payments')?.acceptedCommits).toBeUndefined();
  });

  it('says in the message how to fix an unknown Ticket', () => {
    const project = shop()
      .commit({ id: 'ddddddd1', message: 'Fix fees', paths: ['src/payments/fees.ts'] })
      .acceptedCommits('ddddddd1 payments.T9')
      .build();

    const [problem] = snapshotOf(project).problems;

    expect((problem as { message: string }).message).toContain('payments.T9');
    expect((problem as { message: string }).message).toContain('Correct the Ticket ID');
  });
});

describe('accepted commits: no accepted-commits file', () => {
  it('changes nothing', () => {
    const project = shop()
      .commit({ id: 'fffffff1', message: 'Fix fees', paths: ['src/payments/fees.ts'] })
      .build();

    expect(featureOf(project, 'payments')?.drift).toBe(true);
    expect(snapshotOf(project).problems).toEqual([]);
  });
});
