import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedFeature, InventedProject, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The problems of a project, as its snapshot lists them. */
function problemsOf(project: InventedProject): ProjectSnapshot['problems'] {
  return buildProjectSnapshot({ ...project, now }).problems;
}

/** The problems of a project that has only the Feature `payments`. */
function problemsOfPayments(payments: InventedFeature): ProjectSnapshot['problems'] {
  return problemsOf(inventProject().feature('payments', payments).build());
}

describe('a Ticket without a "Traces to:" line', () => {
  it('is a problem that says how to write the line', () => {
    const problems = problemsOfPayments({
      spec: 'approved',
      tickets: [{ text: 'payments.T1\n\nTake a card payment.' }],
    });

    expect(problems).toEqual([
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

  it('is not reported for a Ticket whose "Traces to:" line the parser already reported', () => {
    const problems = problemsOfPayments({
      spec: 'approved',
      tickets: [{ text: 'payments.T1\n\nTraces to:\n\nTake a card payment.' }],
    });

    expect(problems.map((problem) => problem.code)).toEqual(['line-target-missing']);
  });
});

describe('a Ticket that traces to a User story it cannot trace to', () => {
  it('is a problem when the User story belongs to another Feature', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{ tracesTo: 'customers/S1' }] })
      .feature('customers', { spec: 'approved' })
      .build();

    expect(problemsOf(project)).toEqual([
      {
        code: 'ticket-traces-to-another-feature',
        severity: 'error',
        artifact: 'payments.T1',
        message:
          'payments.T1 traces to customers/S1, a User story of another Feature. Name User stories of the Spec of payments in the "Traces to:" line of the Ticket, or move the Ticket to the Feature customers.',
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    ]);
  });

  it.each([
    { spec: 'has no such User story', payments: { spec: 'approved' } },
    {
      spec: 'had the User story removed',
      payments: { spec: 'approved', userStories: [{}, { text: '(removed)' }] },
    },
    { spec: 'does not exist', payments: { spec: 'none' } },
  ] satisfies { spec: string; payments: InventedFeature }[])(
    'is a problem when the Spec of its Feature $spec',
    ({ payments }) => {
      const problems = problemsOfPayments({ ...payments, tickets: [{ tracesTo: 'payments/S2' }] });

      expect(problems).toEqual([
        {
          code: 'ticket-traces-to-unknown-user-story',
          severity: 'error',
          artifact: 'payments.T1',
          message:
            'payments.T1 traces to payments/S2, and the Spec of payments has no User story S2. Name a User story of that Spec in the "Traces to:" line of the Ticket, or add the User story to the Spec.',
          link: 'https://example.atlassian.net/browse/SHOP-2',
        },
      ]);
    },
  );

  /**
   * A shop in which `payments.T1` traces to a User story of its own Feature, to one of the Feature
   * `customers` and to one that the Spec of `payments` does not have.
   */
  function shopWithOneSoundLink(): ProjectSnapshot {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [{ tracesTo: 'payments/S1, customers/S1, payments/S2' }],
      })
      .feature('customers', { spec: 'approved' })
      .build();
    return buildProjectSnapshot({ ...project, now });
  }

  it('leaves the Ticket with the User stories it can trace to', () => {
    expect(shopWithOneSoundLink().features[0]?.tickets[0]?.userStories).toEqual(['payments/S1']);
  });

  it('gives the User story of the other Feature no Ticket', () => {
    expect(shopWithOneSoundLink().features[1]?.userStories[0]?.tickets).toEqual([]);
  });
});

describe('a User story that no Ticket traces to', () => {
  /** The Feature `payments` with two User stories and one Ticket, which traces to the first. */
  const secondUserStoryUncovered: InventedFeature = {
    userStories: [{}, {}],
    tickets: [{ tracesTo: 'payments/S1' }],
  };
  const noTicketForTheSecond = {
    code: 'user-story-without-ticket',
    severity: 'warning',
    artifact: 'payments/S2',
    message:
      'No Ticket traces to payments/S2, and the breakdown of payments is approved. Write a Ticket for the User story with the line "Traces to: payments/S2", or add the User story to that line of the Ticket that builds it.',
    link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
  };

  it('is a problem once the breakdown is approved', () => {
    const problems = problemsOfPayments({
      ...secondUserStoryUncovered,
      spec: 'approved',
      breakdown: 'approved',
    });

    expect(problems).toEqual([noTicketForTheSecond]);
  });

  it.each([
    { when: 'the breakdown is not approved yet', payments: { spec: 'approved' } },
    {
      when: 'the Spec was edited after the approvals and waits for approval again',
      payments: { spec: 'approved-then-edited', breakdown: 'approved' },
    },
  ] satisfies { when: string; payments: InventedFeature }[])(
    'is no problem while $when',
    ({ payments }) => {
      expect(problemsOfPayments({ ...secondUserStoryUncovered, ...payments })).toEqual([]);
    },
  );

  it('is a problem once the edited Spec is approved again, because the breakdown approval stays valid', () => {
    const problems = problemsOfPayments({
      ...secondUserStoryUncovered,
      spec: 'approved-again',
      breakdown: 'approved',
    });

    expect(problems).toEqual([noTicketForTheSecond]);
  });

  it('is no problem of its own while the Feature has no Tickets at all, which is one problem of the breakdown', () => {
    const problems = problemsOfPayments({
      userStories: [{}, {}],
      spec: 'approved',
      breakdown: 'approved',
    });

    expect(problems).toEqual([
      {
        code: 'approved-breakdown-has-no-tickets',
        severity: 'error',
        artifact: 'payments',
        message:
          'The breakdown of "payments" is approved, but the Feature has no Tickets, so there is nothing to build. Create the Tickets of "payments" in the Tracker and have the breakdown approved again.',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    ]);
  });

  it('is no problem of a Dropped Feature, of which nothing is built any more', () => {
    const problems = problemsOfPayments({
      ...secondUserStoryUncovered,
      spec: 'approved',
      breakdown: 'approved',
      dropped: true,
    });

    expect(problems).toEqual([]);
  });

  it('is no problem for a User story that was removed from the Spec', () => {
    const problems = problemsOfPayments({
      userStories: [{}, { text: '(removed)' }],
      tickets: [{ tracesTo: 'payments/S1' }],
      spec: 'approved',
      breakdown: 'approved',
    });

    expect(problems).toEqual([]);
  });
});

describe('a commit that cites a Ticket that does not exist', () => {
  /** A shop whose only Ticket is `payments.T1`, with a commit that cites `payments.T9`. */
  function shopWithMistypedCommit(commit: { onDefaultBranch: boolean }): InventedProject {
    const project = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{ title: 'Take a card payment' }] })
      .build();
    project.sources.code.commits.push({
      message: 'payments.T9 Take a card payment\n\nCharge the card when the order is placed.',
      onDefaultBranch: commit.onDefaultBranch,
      link: 'https://github.com/acme/shop/commit/9f8e7d6',
    });
    return project;
  }

  it('is a problem when the commit is on the default branch', () => {
    expect(problemsOf(shopWithMistypedCommit({ onDefaultBranch: true }))).toEqual([
      {
        code: 'commit-cites-unknown-ticket',
        severity: 'warning',
        artifact: 'payments.T9',
        message:
          'The commit "payments.T9 Take a card payment" on the default branch cites payments.T9, and the Tracker has no Ticket with that ID. Correct the Ticket ID in the commit message while the commit is fresh, or write the Ticket in the Tracker if it is missing.',
        link: 'https://github.com/acme/shop/commit/9f8e7d6',
      },
    ]);
  });

  it('is no problem while the commit is not merged into the default branch', () => {
    expect(problemsOf(shopWithMistypedCommit({ onDefaultBranch: false }))).toEqual([]);
  });

  it('leaves the commit without a Ticket to follow', () => {
    const project = shopWithMistypedCommit({ onDefaultBranch: true });

    expect(buildProjectSnapshot({ ...project, now }).commits).toEqual([
      {
        message: 'payments.T9 Take a card payment\n\nCharge the card when the order is placed.',
        onDefaultBranch: true,
        tickets: [],
        link: 'https://github.com/acme/shop/commit/9f8e7d6',
      },
    ]);
  });
});

describe('a User story that traces to a Requirement that does not exist', () => {
  /** The Feature `payments`, whose only User story traces to REQ-1 and to REQ-7. */
  const payments: InventedFeature = {
    spec: 'written',
    userStories: [{ tracesTo: 'REQ-1, REQ-7' }],
  };
  const unknownRequirement = {
    code: 'user-story-traces-to-unknown-requirement',
    severity: 'error',
    artifact: 'payments/S1',
    message:
      'payments/S1 traces to REQ-7, a Requirement that the requirements list does not declare. Declare REQ-7 in the requirements list, or name a Requirement that it declares in the "Traces to:" line of the User story.',
    link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
  };

  it('is a problem when the requirements list does not declare the Requirement', () => {
    const project = inventProject().requirements('REQ-1').feature('payments', payments).build();

    expect(problemsOf(project)).toEqual([unknownRequirement]);
  });

  it('is a problem for every Requirement when the project has no requirements list', () => {
    const project = inventProject().feature('payments', payments).build();

    expect(problemsOf(project)).toEqual([
      {
        ...unknownRequirement,
        message:
          'payments/S1 traces to REQ-1, a Requirement that the requirements list does not declare. Declare REQ-1 in the requirements list, or name a Requirement that it declares in the "Traces to:" line of the User story.',
      },
      unknownRequirement,
    ]);
  });

  it('leaves the User story with the Requirements that exist', () => {
    const project = inventProject().requirements('REQ-1').feature('payments', payments).build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features[0]?.userStories[0]?.requirements).toEqual(['REQ-1']);
  });

  it('is no problem for a legacy entry point, which no list declares', () => {
    const problems = problemsOfPayments({
      spec: 'written',
      userStories: [{ tracesTo: 'legacy:GET /invoices' }],
    });

    expect(problems).toEqual([]);
  });
});
