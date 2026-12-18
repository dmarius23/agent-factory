import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, sampleProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

describe('the sample project that ships with the package', () => {
  it('has a Feature at every Feature status from Needs info to Shipped', () => {
    const snapshot = buildProjectSnapshot({ ...sampleProject(), now });

    expect(
      snapshot.features.map((feature) => [feature.name, feature.title, feature.status]),
    ).toEqual([
      ['customers', 'Customer accounts', 'breakdown-awaiting-approval'],
      ['catalogue', 'Product catalogue', 'breakdown-awaiting-approval'],
      ['payments', 'Invoices and payments', 'spec-awaiting-approval'],
      ['shipping', 'Shipping and tracking', 'needs-info'],
      ['returns', 'Returns and refunds', 'spec-in-progress'],
      ['loyalty', 'Loyalty points', 'spec-awaiting-approval'],
      ['search', 'Product search', 'ready'],
      ['basket', 'Shopping basket', 'in-build'],
      ['checkout', 'Checkout', 'in-review'],
      ['reviews', 'Product reviews', 'shipped'],
    ]);
  });

  it('has one Dropped Feature, listed apart', () => {
    const snapshot = buildProjectSnapshot({ ...sampleProject(), now });

    expect(
      snapshot.droppedFeatures.map((feature) => [feature.name, feature.title, feature.status]),
    ).toEqual([['vouchers', 'Gift vouchers', 'dropped']]);
  });

  it('has Features of which some Tickets are done, one with a Ticket closed as wontfix', () => {
    const snapshot = buildProjectSnapshot({ ...sampleProject(), now });

    expect(
      snapshot.features
        .filter((feature) => feature.breakdownApproval !== undefined)
        .map((feature) => [feature.name, feature.ticketsDone, feature.ticketsTotal]),
    ).toEqual([
      ['search', 0, 2],
      ['basket', 1, 3],
      ['checkout', 1, 2],
      ['reviews', 2, 2],
    ]);
  });

  it('has one Feature whose Tickets exist and one whose Tickets do not exist yet', () => {
    const snapshot = buildProjectSnapshot({ ...sampleProject(), now });

    expect(
      snapshot.features
        .filter((feature) => feature.status === 'breakdown-awaiting-approval')
        .map((feature) => [feature.name, feature.tickets.map((ticket) => ticket.id)]),
    ).toEqual([
      ['customers', ['customers.T1', 'customers.T2']],
      ['catalogue', []],
    ]);
  });

  it('has no problem', () => {
    const snapshot = buildProjectSnapshot({ ...sampleProject(), now });

    expect(snapshot.problems).toEqual([]);
  });
});
