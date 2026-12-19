import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { FeatureStatus, InventedFeature } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The Feature status of the Feature `payments` in a project that has only this Feature. */
function statusOf(payments: InventedFeature): FeatureStatus | undefined {
  const project = inventProject().feature('payments', payments).build();
  return buildProjectSnapshot({ ...project, now }).features[0]?.status;
}

describe('the Feature status up to the approval of the Spec', () => {
  it('lists a Feature with its short name, its title, its Feature status and its link', () => {
    const project = inventProject().feature('payments', { title: 'Invoices and payments' }).build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features).toEqual([
      expect.objectContaining({
        name: 'payments',
        title: 'Invoices and payments',
        status: 'spec-in-progress',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      }),
    ]);
  });

  const specsNotSubmitted: { spec: string; payments: InventedFeature }[] = [
    { spec: 'no Spec', payments: { spec: 'none' } },
    { spec: 'a Spec that was never submitted', payments: { spec: 'written' } },
  ];

  it.each(specsNotSubmitted)('shows Spec in progress for a Feature with $spec', ({ payments }) => {
    expect(statusOf(payments)).toBe('spec-in-progress');
  });

  it('shows Spec awaiting approval for a Feature whose Spec is submitted and not approved', () => {
    expect(statusOf({ spec: 'submitted' })).toBe('spec-awaiting-approval');
  });

  const specsNotApproved: { spec: string; payments: InventedFeature }[] = [
    { spec: 'no Spec', payments: { spec: 'none' } },
    { spec: 'a Spec that was never submitted', payments: { spec: 'written' } },
    { spec: 'a Spec that is submitted and not approved', payments: { spec: 'submitted' } },
  ];

  it.each(specsNotApproved)(
    'shows Needs info for a Feature with an open Question and $spec',
    ({ payments }) => {
      expect(statusOf({ ...payments, questions: [{ open: true }] })).toBe('needs-info');
    },
  );

  it('shows Needs info for an extracted Spec whose User story is open on an open Question', () => {
    expect(
      statusOf({
        spec: 'submitted',
        source: 'Extracted from legacy-billing@4f2a9c1 (src/Jobs)',
        userStories: [{ evidence: 'src/Jobs/NightlyBilling.cs', open: 'payments.Q1' }],
        questions: [{ open: true }],
      }),
    ).toBe('needs-info');
  });

  it('shows Needs info when one of the Questions of the Feature is still open', () => {
    expect(statusOf({ spec: 'written', questions: [{ open: false }, { open: true }] })).toBe(
      'needs-info',
    );
  });

  it('does not show Needs info once every Question of the Feature is answered', () => {
    expect(statusOf({ spec: 'submitted', questions: [{ open: false }] })).toBe(
      'spec-awaiting-approval',
    );
  });

  it('does not show Needs info for an open Question of another Feature', () => {
    const project = inventProject()
      .feature('payments', { spec: 'written' })
      .feature('customers', { spec: 'written', questions: [{ open: true }] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features.map((feature) => [feature.name, feature.status])).toEqual([
      ['payments', 'spec-in-progress'],
      ['customers', 'needs-info'],
    ]);
  });

  it('shows Breakdown awaiting approval for a Feature whose Spec is approved and whose breakdown is not', () => {
    expect(statusOf({ spec: 'approved' })).toBe('breakdown-awaiting-approval');
  });

  it('keeps Breakdown awaiting approval when a Question is open after the Spec is approved', () => {
    expect(statusOf({ spec: 'approved', questions: [{ open: true }] })).toBe(
      'breakdown-awaiting-approval',
    );
  });
});

describe('the Tickets of a Feature that waits for the approval of its breakdown', () => {
  it('says that no Tickets exist yet', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features).toEqual([
      expect.objectContaining({ status: 'breakdown-awaiting-approval', tickets: [] }),
    ]);
  });

  it('lists the Tickets that exist, each with its Ticket ID, its title, its Ticket status and its link', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [{ title: 'Send an invoice' }, { title: 'Refund an invoice' }],
      })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features).toEqual([
      expect.objectContaining({
        status: 'breakdown-awaiting-approval',
        tickets: [
          expect.objectContaining({
            id: 'payments.T1',
            title: 'Send an invoice',
            status: 'ready-for-agent',
            link: 'https://example.atlassian.net/browse/SHOP-2',
          }),
          expect.objectContaining({
            id: 'payments.T2',
            title: 'Refund an invoice',
            status: 'ready-for-agent',
            link: 'https://example.atlassian.net/browse/SHOP-3',
          }),
        ],
      }),
    ]);
  });

  it('lists a Ticket under the Feature that its Ticket ID names', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved' })
      .feature('customers', { spec: 'approved', tickets: [{ title: 'Store a customer' }] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(
      snapshot.features.map((feature) => [
        feature.name,
        feature.tickets.map((ticket) => ticket.id),
      ]),
    ).toEqual([
      ['payments', []],
      ['customers', ['customers.T1']],
    ]);
  });
});
