import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedTicket, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

function ticketsOf(...tickets: InventedTicket[]): ProjectSnapshot['features'][number]['tickets'] {
  const project = inventProject().feature('payments', { spec: 'approved', tickets }).build();
  return buildProjectSnapshot({ ...project, now }).features[0]?.tickets ?? [];
}

describe('what a Ticket shows on the Ticket board', () => {
  it('names its assignee, and leaves it out for a Ticket nobody holds', () => {
    const [held, free] = ticketsOf({ assignee: { name: 'Ion Radu', account: 'ionradu' } }, {});
    expect(held?.assignee).toBe('Ion Radu');
    expect(free).not.toHaveProperty('assignee');
  });

  it('links the open pull request that cites it, and leaves it out otherwise', () => {
    const [inReview, plain] = ticketsOf({ title: 'Charge cards', work: ['open-pull-request'] }, {});
    expect(inReview?.pullRequest).toEqual({
      title: 'payments.T1 Charge cards',
      link: 'https://github.com/acme/shop/pull/1',
    });
    expect(plain).not.toHaveProperty('pullRequest');
  });

  it.each([
    { name: 'ready for an agent and unblocked', tickets: [{}], expected: [true] },
    {
      name: 'ready for a person and unblocked',
      tickets: [{ status: 'Ready for human' }],
      expected: [true],
    },
    { name: 'still in triage', tickets: [{ status: 'Needs info' }], expected: [false] },
    {
      name: 'already in build',
      tickets: [{ work: ['unmerged-branch' as const] }],
      expected: [false],
    },
    {
      name: 'blocked by a Ticket that is not done',
      tickets: [{}, { blockedBy: ['payments.T1'] }],
      expected: [true, false],
    },
    {
      name: 'blocked by a Ticket that is done',
      tickets: [{ work: ['commit-on-default-branch' as const] }, { blockedBy: ['payments.T1'] }],
      expected: [false, true],
    },
  ])('can start now when it is $name', ({ tickets, expected }) => {
    expect(ticketsOf(...tickets).map((ticket) => ticket.canStart)).toEqual(expected);
  });
});
