import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, sampleProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

describe('the sample project that ships with the package', () => {
  it('has a Feature at every Feature status up to the approval of the Spec', () => {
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
