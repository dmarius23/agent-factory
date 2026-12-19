import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { FeatureStatus, InventedFeature, InventedTicket } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The Feature status of the Feature `payments` in a project that has only this Feature. */
function statusOf(payments: InventedFeature): FeatureStatus | undefined {
  const project = inventProject().feature('payments', payments).build();
  return buildProjectSnapshot({ ...project, now }).features[0]?.status;
}

/** The Feature status of `payments` once its Spec and its breakdown are approved and it has the given Tickets. */
function statusWith(...tickets: InventedTicket[]): FeatureStatus | undefined {
  return statusOf({ spec: 'approved', breakdown: 'approved', tickets });
}

describe('the Feature status once the breakdown is approved', () => {
  it('shows Ready for a Feature of which no Ticket has started', () => {
    expect(statusWith({ status: 'Ready for agent' }, { status: 'Draft' })).toBe('ready');
  });

  it('shows Shipped for a Feature of which every Ticket is done', () => {
    expect(
      statusWith({ work: ['commit-on-default-branch'] }, { work: ['commit-on-default-branch'] }),
    ).toBe('shipped');
  });

  it('ignores a Ticket closed as wontfix when every other Ticket is done', () => {
    expect(statusWith({ work: ['commit-on-default-branch'] }, { status: "Won't do" })).toBe(
      'shipped',
    );
  });

  it('does not show Shipped for a Feature of which every Ticket is closed as wontfix and none is done', () => {
    expect(statusWith({ status: "Won't do" }, { status: "Won't do" })).toBe('ready');
  });

  it('shows In review for a Feature of which every Ticket that is not done is in review', () => {
    expect(
      statusWith(
        { work: ['commit-on-default-branch'] },
        { work: ['open-pull-request'] },
        { work: ['open-pull-request'] },
      ),
    ).toBe('in-review');
  });

  it.each<{ tickets: string; payments: InventedTicket[] }>([
    {
      tickets: 'one Ticket is in build and no other has started',
      payments: [{ work: ['unmerged-branch'] }, { status: 'Ready for agent' }],
    },
    {
      tickets: 'one Ticket is done and no other has started',
      payments: [{ work: ['commit-on-default-branch'] }, { status: 'Ready for human' }],
    },
    {
      tickets: 'one Ticket is in review and no other has started',
      payments: [{ work: ['open-pull-request'] }, { status: 'Draft' }],
    },
    {
      tickets: 'one Ticket is in review and another is in build',
      payments: [{ work: ['open-pull-request'] }, { work: ['unmerged-commit'] }],
    },
    {
      tickets: 'every Ticket is done but one, which is in build',
      payments: [
        { work: ['commit-on-default-branch'] },
        { work: ['commit-on-default-branch'] },
        { work: ['unmerged-branch'] },
      ],
    },
  ])('shows In build in any other case: $tickets', ({ payments }) => {
    expect(statusWith(...payments)).toBe('in-build');
  });
});

describe('the order of the rows of the Feature status once the breakdown is approved', () => {
  it.each<{ feature: string; payments: InventedFeature; status: FeatureStatus }>([
    {
      feature: 'whose approved Spec was edited while a Ticket is in build',
      payments: {
        spec: 'approved-then-edited',
        breakdown: 'approved',
        tickets: [{ work: ['unmerged-branch'] }],
      },
      status: 'spec-awaiting-approval',
    },
    {
      feature: 'whose edited Spec was approved again, while a Ticket is in build',
      payments: {
        spec: 'approved-again',
        breakdown: 'approved',
        tickets: [{ work: ['unmerged-branch'] }],
      },
      status: 'in-build',
    },
    {
      feature: 'with an open Question and no Ticket started',
      payments: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ status: 'Ready for agent' }],
        questions: [{ open: true }],
      },
      status: 'ready',
    },
    {
      feature: 'of which every Ticket is done, before In review',
      payments: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['commit-on-default-branch'] }],
      },
      status: 'shipped',
    },
    {
      feature: 'that has no Tickets, before In review',
      payments: { spec: 'approved', breakdown: 'approved' },
      status: 'ready',
    },
    {
      feature: 'of which every Ticket is in review and none is done',
      payments: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['open-pull-request'] }, { work: ['open-pull-request'] }],
      },
      status: 'in-review',
    },
    {
      feature: 'of which one Ticket is in review and the other is closed as wontfix',
      payments: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['open-pull-request'] }, { status: "Won't do" }],
      },
      status: 'in-review',
    },
  ])('gives $status to a Feature $feature', ({ payments, status }) => {
    expect(statusOf(payments)).toBe(status);
  });
});

describe('a Feature that the Tracker marks as dropped', () => {
  it.each<{ feature: string; giftCards: InventedFeature }>([
    { feature: 'with an open Question', giftCards: { questions: [{ open: true }] } },
    { feature: 'whose Spec waits for approval', giftCards: { spec: 'submitted' } },
    {
      feature: 'of which every Ticket is done',
      giftCards: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['commit-on-default-branch'] }],
      },
    },
  ])('shows Dropped before any other Feature status: a Feature $feature', ({ giftCards }) => {
    const project = inventProject()
      .feature('gift-cards', { ...giftCards, dropped: true })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.droppedFeatures.map((feature) => feature.status)).toEqual(['dropped']);
    expect(snapshot.features).toEqual([]);
  });

  it('shows Dropped and is listed apart from the other Features', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved' })
      .feature('gift-cards', { title: 'Gift cards', dropped: true })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features.map((feature) => feature.name)).toEqual(['payments']);
    expect(snapshot.droppedFeatures).toEqual([
      expect.objectContaining({
        name: 'gift-cards',
        title: 'Gift cards',
        status: 'dropped',
        link: 'https://example.atlassian.net/browse/SHOP-2',
      }),
    ]);
  });
});

describe('the number of Tickets of a Feature that are done', () => {
  /** How many Tickets of `payments` are done, and out of how many. */
  function ticketsDoneOf(payments: InventedFeature): [done: number, total: number] | undefined {
    const project = inventProject().feature('payments', payments).build();
    const feature = buildProjectSnapshot({ ...project, now }).features[0];
    return feature && [feature.ticketsDone, feature.ticketsTotal];
  }

  it('is carried by the Feature with the total', () => {
    expect(
      ticketsDoneOf({
        spec: 'approved',
        breakdown: 'approved',
        tickets: [
          { work: ['commit-on-default-branch'] },
          { work: ['commit-on-default-branch'] },
          { work: ['open-pull-request'] },
          { work: ['unmerged-branch'] },
          { status: 'Ready for agent' },
        ],
      }),
    ).toEqual([2, 5]);
  });

  it('does not count a Ticket closed as wontfix', () => {
    expect(
      ticketsDoneOf({
        spec: 'approved',
        breakdown: 'approved',
        tickets: [
          { work: ['commit-on-default-branch'] },
          { status: "Won't do" },
          { status: 'Ready for human' },
        ],
      }),
    ).toEqual([1, 2]);
  });
});

describe('an approved breakdown with no Tickets', () => {
  it('is a problem that says how to fix it', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', breakdown: 'approved' })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([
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

  it.each<{ feature: string; payments: InventedFeature }>([
    { feature: 'whose breakdown is not approved', payments: { spec: 'approved' } },
    {
      feature: 'whose approved breakdown has a Ticket',
      payments: { spec: 'approved', breakdown: 'approved', tickets: [{ status: 'Draft' }] },
    },
    {
      feature: 'that was dropped in the Tracker',
      payments: { spec: 'approved', breakdown: 'approved', dropped: true },
    },
  ])('is no problem of a Feature $feature', ({ payments }) => {
    const project = inventProject().feature('payments', payments).build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('the moment the last Ticket of a Feature is merged', () => {
  /** The Feature status of `payments` and how many of its Tickets are done, out of how many. */
  function standingWith(...tickets: InventedTicket[]): [string, number, number] | undefined {
    const project = inventProject()
      .feature('payments', { spec: 'approved', breakdown: 'approved', tickets })
      .build();
    const feature = buildProjectSnapshot({ ...project, now }).features[0];
    return feature && [feature.status, feature.ticketsDone, feature.ticketsTotal];
  }

  it('shows In review while the pull request of the last Ticket is open', () => {
    expect(
      standingWith(
        { work: ['commit-on-default-branch'] },
        { work: ['unmerged-commit', 'open-pull-request'] },
      ),
    ).toEqual(['in-review', 1, 2]);
  });

  it('shows Shipped as soon as the work of the last Ticket is on the default branch', () => {
    expect(
      standingWith({ work: ['commit-on-default-branch'] }, { work: ['commit-on-default-branch'] }),
    ).toEqual(['shipped', 2, 2]);
  });

  it('goes back to In build when new work cites a Ticket that was done', () => {
    expect(
      standingWith(
        { work: ['commit-on-default-branch'] },
        { work: ['commit-on-default-branch', 'unmerged-branch'] },
      ),
    ).toEqual(['in-build', 1, 2]);
  });
});

describe('a Feature with a Ticket whose Ticket status is Unknown', () => {
  it('shows Unknown once the breakdown is approved, because the rows that look at the Tickets cannot be told apart', () => {
    expect(statusWith({ work: ['commit-on-default-branch'] }, { status: 'On hold' })).toBe(
      'unknown',
    );
  });

  it('keeps Breakdown awaiting approval while the breakdown is not approved', () => {
    expect(statusOf({ spec: 'approved', tickets: [{ status: 'On hold' }] })).toBe(
      'breakdown-awaiting-approval',
    );
  });
});
