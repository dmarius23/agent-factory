import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The invented project with the given sources reported as unreadable, their facts left empty. */
function withUnreadable(
  project: InventedProject,
  ...unreadable: { source: 'tracker' | 'spec-store' | 'approvals' | 'code'; reason: string }[]
): InventedProject {
  return { ...project, sources: { ...project.sources, unreadable } };
}

/** A project with a Feature in build, a Feature with a submitted Spec and a Dropped Feature. */
function shop(): InventedProject {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      breakdown: 'approved',
      tickets: [
        { status: 'In build', work: ['unmerged-branch'] },
        { status: "Won't do" },
        { status: 'Draft' },
      ],
    })
    .feature('customers', { spec: 'submitted' })
    .feature('vouchers', { dropped: true })
    .build();
}

describe('the sources that were read', () => {
  it('lists the four sources as read, and the time the snapshot was built', () => {
    const snapshot = buildProjectSnapshot({ ...shop(), now });

    expect(snapshot.sources).toEqual([
      { source: 'tracker', read: true },
      { source: 'spec-store', read: true },
      { source: 'approvals', read: true },
      { source: 'code', read: true },
    ]);
    expect(snapshot.builtAt).toBe('2026-12-18T09:30:00.000Z');
  });

  it('names an unreadable source and the reason, and still builds the snapshot from the others', () => {
    const project = withUnreadable(shop(), {
      source: 'code',
      reason: 'GitHub answered 503 Service Unavailable.',
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.sources).toEqual([
      { source: 'tracker', read: true },
      { source: 'spec-store', read: true },
      { source: 'approvals', read: true },
      { source: 'code', read: false, reason: 'GitHub answered 503 Service Unavailable.' },
    ]);
    expect(snapshot.features.map((feature) => feature.name)).toEqual(['payments', 'customers']);
    expect(snapshot.droppedFeatures.map((feature) => feature.name)).toEqual(['vouchers']);
  });
});

describe('Unknown where a fact of an unreadable source is missing', () => {
  it('gives Unknown to the Ticket status of every Ticket that git could change, when the code cannot be read', () => {
    const project = withUnreadable(shop(), { source: 'code', reason: 'GitHub is down.' });

    const snapshot = buildProjectSnapshot({ ...project, now });

    const payments = snapshot.features.find((feature) => feature.name === 'payments');
    expect(payments?.tickets.map((ticket) => ticket.status)).toEqual([
      'unknown',
      'wontfix',
      'unknown',
    ]);
    expect(payments?.status).toBe('unknown');
  });

  it('guesses no difference between the Tracker and git when the code cannot be read', () => {
    const project = withUnreadable(shop(), { source: 'code', reason: 'GitHub is down.' });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });

  it('keeps a Feature status that needs nothing of git, when the code cannot be read', () => {
    const project = withUnreadable(shop(), { source: 'code', reason: 'GitHub is down.' });

    const snapshot = buildProjectSnapshot({ ...project, now });

    const customers = snapshot.features.find((feature) => feature.name === 'customers');
    expect(customers?.status).toBe('spec-awaiting-approval');
  });

  it.each([{ source: 'spec-store' as const }, { source: 'approvals' as const }])(
    'gives Unknown to the Feature status of a live Feature when the $source cannot be read',
    ({ source }) => {
      const project = withUnreadable(shop(), { source, reason: 'The store timed out.' });

      const snapshot = buildProjectSnapshot({ ...project, now });

      expect(snapshot.features.map((feature) => feature.status)).toEqual(['unknown', 'unknown']);
      expect(snapshot.droppedFeatures.map((feature) => feature.status)).toEqual(['dropped']);
    },
  );

  it.each([
    { source: 'code' as const, waitingOn: { people: 1, agents: 0, nothing: 0 }, unknown: 1 },
    { source: 'spec-store' as const, waitingOn: { people: 0, agents: 0, nothing: 0 }, unknown: 2 },
    { source: 'approvals' as const, waitingOn: { people: 0, agents: 0, nothing: 0 }, unknown: 2 },
  ])(
    'gives no actors to an Unknown Feature and leaves it out of the counts of who is waited on when the $source cannot be read',
    ({ source, waitingOn, unknown }) => {
      const project = withUnreadable(shop(), { source, reason: 'The source is down.' });

      const snapshot = buildProjectSnapshot({ ...project, now });

      const payments = snapshot.features.find((feature) => feature.name === 'payments');
      expect(payments?.status).toBe('unknown');
      expect(payments?.actsNext).toEqual({ waitingOn: 'nothing', actors: [] });
      expect(snapshot.waitingOn).toEqual(waitingOn);
      expect(snapshot.unknownFeatures).toBe(unknown);
    },
  );

  it.each([{ source: 'spec-store' as const }, { source: 'approvals' as const }])(
    'does not Block a Feature on a Feature it cannot tell the stage of when the $source cannot be read',
    ({ source }) => {
      const project = inventProject()
        .feature('payments', { spec: 'approved' })
        .feature('invoices', { spec: 'submitted', dependsOn: ['payments@spec-approved'] })
        .build();

      const snapshot = buildProjectSnapshot({
        ...withUnreadable(project, { source, reason: 'The store timed out.' }),
        now,
      });

      const invoices = snapshot.features.find((feature) => feature.name === 'invoices');
      expect(invoices?.blocked).toBe(false);
      expect(invoices?.waitsFor).toEqual([]);
      expect(invoices?.dependenciesUnknown).toEqual([
        { feature: 'payments', stage: 'spec-approved' },
      ]);
    },
  );

  it('reports no commit that cites an unknown Ticket when the Tracker cannot be read', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['commit-on-default-branch'] }],
      })
      .build();

    const snapshot = buildProjectSnapshot({
      ...withUnreadable(project, { source: 'tracker', reason: 'Jira refused the token.' }),
      now,
    });

    expect(snapshot.problems).toEqual([]);
  });

  it('reports no Ticket that traces to a missing User story when the Spec store cannot be read', () => {
    const project = withUnreadable(shop(), { source: 'spec-store', reason: 'Timed out.' });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });

  it('shows no Feature when the Tracker cannot be read, and says so', () => {
    const project = withUnreadable(shop(), {
      source: 'tracker',
      reason: 'Jira refused the token.',
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features).toEqual([]);
    expect(snapshot.sources[0]).toEqual({
      source: 'tracker',
      read: false,
      reason: 'Jira refused the token.',
    });
  });
});

describe('one list of problems', () => {
  it('lists the errors before the warnings, and keeps the order of the finding within each', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        specApprovedBy: { name: 'Dan Ilie', account: '712020:ffff' },
        tickets: [{ text: 'payments.T1\n\nRefund an invoice.' }],
      })
      .feature('customers', { dependsOn: ['loyalty@shipped'] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems.map(({ code, severity }) => `${severity} ${code}`)).toEqual([
      'error ticket-without-traces-to',
      'error dependency-on-unknown-feature',
      'warning spec-approver-not-listed',
      'warning user-story-without-ticket',
    ]);
  });

  it('gives every problem of the rules a code, a severity, the artifact, a message and a link', () => {
    const project = inventProject()
      .feature('payments', { tickets: [{ text: 'payments.T1\n\nRefund an invoice.' }] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([
      {
        code: 'ticket-without-traces-to',
        severity: 'error',
        artifact: 'payments.T1',
        message:
          'payments.T1 has no "Traces to:" line. Add one that names the User stories of the Spec of payments that the Ticket is built for, such as "Traces to: payments/S1".',
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    ]);
  });
});

describe('findings of other features', () => {
  it('attaches the findings of another feature to its Feature, whatever their content', () => {
    const project = shop();
    const finding = { by: 'coverage', content: { missing: ['REQ-3'], percent: 60 } };

    const snapshot = buildProjectSnapshot({
      ...project,
      now,
      findings: [{ feature: 'payments', ...finding }],
    });

    expect(snapshot.features.find((feature) => feature.name === 'payments')?.findings).toEqual([
      finding,
    ]);
    expect(snapshot.features.find((feature) => feature.name === 'customers')).not.toHaveProperty(
      'findings',
    );
  });

  it('keeps the findings of each feature apart and in the order they were given', () => {
    const snapshot = buildProjectSnapshot({
      ...shop(),
      now,
      findings: [
        { feature: 'customers', by: 'drift', content: 'Spec edited after the build began.' },
        { feature: 'customers', by: 'coverage', content: 7 },
      ],
    });

    expect(snapshot.features.find((feature) => feature.name === 'customers')?.findings).toEqual([
      { by: 'drift', content: 'Spec edited after the build began.' },
      { by: 'coverage', content: 7 },
    ]);
  });

  it('attaches findings to a Dropped Feature too', () => {
    const snapshot = buildProjectSnapshot({
      ...shop(),
      now,
      findings: [{ feature: 'vouchers', by: 'coverage', content: null }],
    });

    expect(snapshot.droppedFeatures[0]?.findings).toEqual([{ by: 'coverage', content: null }]);
  });
});

describe('a project with several hundred Features', () => {
  it('is built into the snapshot in well under a second', () => {
    const builder = inventProject();
    for (let index = 1; index <= 600; index++) {
      builder.feature(`feature-${index}`, {
        spec: 'approved',
        breakdown: 'approved',
        dependsOn: index > 1 ? [`feature-${index - 1}@spec-approved`] : [],
        tickets: [
          { status: 'Done', work: ['commit-on-default-branch'] },
          { status: 'In build', work: ['unmerged-branch'] },
          { status: 'Ready for agent' },
        ],
        questions: [{ open: false }],
      });
    }
    const project = builder.build();

    const started = performance.now();
    const snapshot = buildProjectSnapshot({ ...project, now });
    const milliseconds = performance.now() - started;

    expect(snapshot.features).toHaveLength(600);
    expect(snapshot.problems).toEqual([]);
    expect(snapshot.features[599]?.status).toBe('in-build');
    // Building takes some tens of milliseconds on a laptop. The bound is 1000, the "well under a
    // second" of the Spec, so that a slow shared machine does not fail it, while a step that grows
    // with the square of the Features (600 x 600 x their Tickets) still would.
    expect(milliseconds).toBeLessThan(1000);
  });
});

describe('a Ticket or a Question that belongs to no Feature of the project', () => {
  it.each([
    {
      artifact: 'Ticket',
      payments: { tickets: [{ text: 'orders.T1\n\nTraces to: orders/S1\n\nRefund an order.' }] },
      code: 'ticket-of-unknown-feature',
      id: 'orders.T1',
      link: 'https://example.atlassian.net/browse/SHOP-2',
    },
    {
      artifact: 'Question',
      payments: { questions: [{ open: true, text: 'orders.Q1\n\nWhich currencies?' }] },
      code: 'question-of-unknown-feature',
      id: 'orders.Q1',
      link: 'https://example.atlassian.net/browse/SHOP-2',
    },
  ])('is a problem for a $artifact whose ID names an unknown Feature', (row) => {
    const project = inventProject().feature('payments', row.payments).build();

    const { problems } = buildProjectSnapshot({ ...project, now });

    expect(problems.filter(({ code }) => code === row.code)).toEqual([
      {
        code: row.code,
        severity: 'error',
        artifact: row.id,
        message: `${row.id} names the Feature "orders", which is not a Feature of the project, so it shows under no Feature. Correct the short name in the ${row.artifact} ID, or add a Feature record for "orders".`,
        link: row.link,
      },
    ]);
  });
});
