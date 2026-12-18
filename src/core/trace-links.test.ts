import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { ProjectSnapshot, Ticket } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/**
 * A shop whose Feature `payments` has two User stories and two Tickets. S1 traces to the
 * Requirement REQ-1, S2 to the legacy entry point `GET /invoices`. The Ticket `payments.T1` traces
 * to S1 and has a commit on the default branch; `payments.T2` traces to both User stories and has
 * a commit that is not merged.
 */
function shop(): ProjectSnapshot {
  const project = inventProject()
    .requirements('REQ-1', 'REQ-2')
    .feature('payments', {
      spec: 'approved',
      userStories: [
        { text: 'As a customer, I want to pay by card.', tracesTo: 'REQ-1' },
        { text: 'As a customer, I want to see my invoices.', tracesTo: 'legacy:GET /invoices' },
      ],
      tickets: [
        {
          title: 'Take a card payment',
          tracesTo: 'payments/S1',
          work: ['commit-on-default-branch'],
        },
        {
          title: 'List the invoices',
          tracesTo: 'payments/S1, payments/S2',
          work: ['unmerged-commit'],
        },
      ],
    })
    .build();
  return buildProjectSnapshot({ ...project, now });
}

/** The Ticket with the given Ticket ID, wherever it stands in the snapshot. */
function ticket(snapshot: ProjectSnapshot, id: string): Ticket | undefined {
  return snapshot.features.flatMap((feature) => feature.tickets).find((found) => found.id === id);
}

describe('following a commit to the reason it exists', () => {
  it('leads from a commit to the Ticket it cites', () => {
    expect(shop().commits).toEqual([
      {
        message: 'payments.T1 Take a card payment',
        onDefaultBranch: true,
        tickets: ['payments.T1'],
        link: 'https://github.com/acme/shop/commit/1a2b3c1',
      },
      {
        message: 'payments.T2 List the invoices',
        onDefaultBranch: false,
        tickets: ['payments.T2'],
        link: 'https://github.com/acme/shop/commit/1a2b3c2',
      },
    ]);
  });

  it.each([
    { id: 'payments.T1', userStories: ['payments/S1'] },
    { id: 'payments.T2', userStories: ['payments/S1', 'payments/S2'] },
  ])('leads from the Ticket $id to the User stories it traces to', ({ id, userStories }) => {
    expect(ticket(shop(), id)?.userStories).toEqual(userStories);
  });

  it('leads from a User story to the Requirement it traces to', () => {
    expect(shop().features[0]?.userStories[0]).toMatchObject({
      id: 'payments/S1',
      requirements: ['REQ-1'],
      legacyEntryPoints: [],
    });
  });

  it('leads from a User story to the legacy entry point it traces to', () => {
    expect(shop().features[0]?.userStories[1]).toMatchObject({
      id: 'payments/S2',
      requirements: [],
      legacyEntryPoints: ['legacy:GET /invoices'],
    });
  });
});

describe('following a Requirement to what was built for it', () => {
  it('leads from each Requirement to the User stories that trace to it', () => {
    expect(shop().requirements).toEqual([
      {
        id: 'REQ-1',
        userStories: ['payments/S1'],
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002',
      },
      {
        id: 'REQ-2',
        userStories: [],
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002',
      },
    ]);
  });

  it('leads from a legacy entry point to the User stories that trace to it', () => {
    expect(shop().legacyEntryPoints).toEqual([
      { id: 'legacy:GET /invoices', name: 'GET /invoices', userStories: ['payments/S2'] },
    ]);
  });

  it('leads from each User story to the Tickets that trace to it', () => {
    expect(shop().features[0]?.userStories).toEqual([
      {
        id: 'payments/S1',
        text: 'As a customer, I want to pay by card.',
        requirements: ['REQ-1'],
        legacyEntryPoints: [],
        tickets: ['payments.T1', 'payments.T2'],
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      },
      {
        id: 'payments/S2',
        text: 'As a customer, I want to see my invoices.',
        requirements: [],
        legacyEntryPoints: ['legacy:GET /invoices'],
        tickets: ['payments.T2'],
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      },
    ]);
  });

  it.each([
    {
      id: 'payments.T1',
      commits: [
        {
          message: 'payments.T1 Take a card payment',
          onDefaultBranch: true,
          tickets: ['payments.T1'],
          link: 'https://github.com/acme/shop/commit/1a2b3c1',
        },
      ],
    },
    {
      id: 'payments.T2',
      commits: [
        {
          message: 'payments.T2 List the invoices',
          onDefaultBranch: false,
          tickets: ['payments.T2'],
          link: 'https://github.com/acme/shop/commit/1a2b3c2',
        },
      ],
    },
  ])('leads from the Ticket $id to the commits that cite it', ({ id, commits }) => {
    expect(ticket(shop(), id)?.commits).toEqual(commits);
  });
});

describe('the Tickets that block a Ticket', () => {
  /**
   * A shop in which `payments.T2` is blocked by `payments.T1` of its own Feature and by
   * `customers.T1` of another, and nothing blocks the other two Tickets.
   */
  function shopWithBlockedTicket(): ProjectSnapshot {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [
          { title: 'Take a card payment' },
          { title: 'Refund a card payment', blockedBy: ['payments.T1', 'customers.T1'] },
        ],
      })
      .feature('customers', { spec: 'approved', tickets: [{ title: 'Register a customer' }] })
      .build();
    return buildProjectSnapshot({ ...project, now });
  }

  it.each([
    { id: 'payments.T1', blockedBy: [] },
    { id: 'payments.T2', blockedBy: ['payments.T1', 'customers.T1'] },
    { id: 'customers.T1', blockedBy: [] },
  ])('are $blockedBy for the Ticket $id', ({ id, blockedBy }) => {
    expect(ticket(shopWithBlockedTicket(), id)?.blockedBy).toEqual(blockedBy);
  });
});
