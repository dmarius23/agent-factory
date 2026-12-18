import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { Feature, InventedFeature, InventedTicket, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The Tickets of a Feature whose breakdown is approved: without one, the approved breakdown is itself a problem. */
const oneTicket: InventedTicket[] = [{ title: 'Send an invoice' }];

/** The snapshot of a project that has only the Feature `payments`. */
function snapshotOf(payments: InventedFeature): ProjectSnapshot {
  const project = inventProject().feature('payments', payments).build();
  return buildProjectSnapshot({ ...project, now });
}

/** The Feature `payments` in the snapshot of a project that has only this Feature. */
function paymentsOf(payments: InventedFeature): Feature | undefined {
  return snapshotOf(payments).features[0];
}

describe('the approval of the Spec of a Feature', () => {
  it('says who approved the Spec, when, and which version', () => {
    expect(paymentsOf({ spec: 'approved' })?.specApproval).toEqual({
      by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
      at: '2026-12-03T09:00:00Z',
      version: '1',
      ofCurrentVersion: true,
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
  });

  const specsNeverApproved: { spec: string; payments: InventedFeature }[] = [
    { spec: 'no Spec', payments: { spec: 'none' } },
    { spec: 'a Spec that was never submitted', payments: { spec: 'written' } },
    { spec: 'a Spec that is submitted and not approved', payments: { spec: 'submitted' } },
  ];

  it.each(specsNeverApproved)('names no Spec approval for a Feature with $spec', ({ payments }) => {
    expect(paymentsOf(payments)?.specApproval).toBeUndefined();
  });
});

describe('a Feature whose Spec was edited after it was approved', () => {
  it('goes back to Spec awaiting approval', () => {
    expect(paymentsOf({ spec: 'approved-then-edited' })?.status).toBe('spec-awaiting-approval');
  });

  it('shows which version of the Spec was approved, by whom and when', () => {
    expect(paymentsOf({ spec: 'approved-then-edited' })?.specApproval).toEqual({
      by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
      at: '2026-12-03T09:00:00Z',
      version: '1',
      ofCurrentVersion: false,
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
  });

  it('shows Needs info while one of its Questions is open', () => {
    expect(paymentsOf({ spec: 'approved-then-edited', questions: [{ open: true }] })?.status).toBe(
      'needs-info',
    );
  });
});

describe('a Feature whose edited Spec was approved again', () => {
  it('shows Breakdown awaiting approval again', () => {
    expect(paymentsOf({ spec: 'approved-again' })?.status).toBe('breakdown-awaiting-approval');
  });

  it('shows the approval of the current version of the Spec', () => {
    expect(paymentsOf({ spec: 'approved-again' })?.specApproval).toEqual({
      by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
      at: '2026-12-06T09:00:00Z',
      version: '2',
      ofCurrentVersion: true,
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
  });

  it('shows the latest approval when the Spec was edited once more, whatever order the approvals come in', () => {
    const project = inventProject().feature('payments', { spec: 'approved-again' }).build();
    project.sources.specStore.specs.forEach((spec) => {
      spec.version = '3';
    });
    project.sources.approvals.features.forEach((approvals) => {
      approvals.specApprovals.reverse();
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features).toEqual([
      expect.objectContaining({
        status: 'spec-awaiting-approval',
        specApproval: {
          by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
          at: '2026-12-06T09:00:00Z',
          version: '2',
          ofCurrentVersion: false,
          link: 'https://example.atlassian.net/browse/SHOP-1',
        },
      }),
    ]);
  });
});

describe('the approval of the breakdown of a Feature', () => {
  it('says who approved the breakdown and when', () => {
    expect(paymentsOf({ spec: 'approved', breakdown: 'approved' })?.breakdownApproval).toEqual({
      by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
      at: '2026-12-04T09:00:00Z',
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
  });

  it('names no breakdown approval while the breakdown is not approved', () => {
    expect(paymentsOf({ spec: 'approved' })?.breakdownApproval).toBeUndefined();
  });

  const specsAfterTheBreakdownWasApproved: { spec: string; payments: InventedFeature }[] = [
    {
      spec: 'was edited afterwards',
      payments: { spec: 'approved-then-edited', breakdown: 'approved', tickets: oneTicket },
    },
    {
      spec: 'was edited afterwards and approved again',
      payments: { spec: 'approved-again', breakdown: 'approved', tickets: oneTicket },
    },
  ];

  it.each(specsAfterTheBreakdownWasApproved)('stays valid when the Spec $spec', ({ payments }) => {
    const snapshot = snapshotOf(payments);

    expect(snapshot.features[0]?.breakdownApproval).toEqual({
      by: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
      at: '2026-12-04T09:00:00Z',
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
    expect(snapshot.problems).toEqual([]);
  });
});

const danIlie = { name: 'Dan Ilie', account: '712020:9f8e7d6c' };

describe('an approval by a person who is not among the approvers of the Project configuration', () => {
  it('counts as the approval of the Spec', () => {
    expect(paymentsOf({ spec: 'approved', specApprovedBy: danIlie })).toEqual(
      expect.objectContaining({
        status: 'breakdown-awaiting-approval',
        specApproval: {
          by: { name: 'Dan Ilie', account: '712020:9f8e7d6c' },
          at: '2026-12-03T09:00:00Z',
          version: '1',
          ofCurrentVersion: true,
          link: 'https://example.atlassian.net/browse/SHOP-1',
        },
      }),
    );
  });

  it('is reported as a problem of the Spec approval', () => {
    expect(snapshotOf({ spec: 'approved', specApprovedBy: danIlie }).problems).toEqual([
      {
        code: 'spec-approver-not-listed',
        severity: 'warning',
        artifact: 'payments',
        message:
          'Dan Ilie approved the Spec of "payments" and is not among the Spec approvers of the Project configuration. The approval counts. Add Dan Ilie to "spec-approvers" in docs/agents/agent-factory.md, or ask a Spec approver to approve the Spec.',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    ]);
  });

  it('counts as the approval of the breakdown', () => {
    expect(
      paymentsOf({ spec: 'approved', breakdown: 'approved', breakdownApprovedBy: danIlie })
        ?.breakdownApproval,
    ).toEqual({
      by: { name: 'Dan Ilie', account: '712020:9f8e7d6c' },
      at: '2026-12-04T09:00:00Z',
      link: 'https://example.atlassian.net/browse/SHOP-1',
    });
  });

  it('is reported as a problem of the breakdown approval', () => {
    expect(
      snapshotOf({
        spec: 'approved',
        breakdown: 'approved',
        tickets: oneTicket,
        breakdownApprovedBy: danIlie,
      }).problems,
    ).toEqual([
      {
        code: 'breakdown-approver-not-listed',
        severity: 'warning',
        artifact: 'payments',
        message:
          'Dan Ilie approved the breakdown of "payments" and is not among the breakdown approvers of the Project configuration. The approval counts. Add Dan Ilie to "breakdown-approvers" in docs/agents/agent-factory.md, or ask a breakdown approver to approve the breakdown.',
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    ]);
  });

  it('is reported once, for the approval that the Feature shows, and not for every earlier one', () => {
    expect(
      snapshotOf({ spec: 'approved-again', specApprovedBy: danIlie }).problems.map(
        (problem) => problem.code,
      ),
    ).toEqual(['spec-approver-not-listed']);
  });

  it('is reported for the breakdown when the person may approve Specs only', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', breakdown: 'approved', tickets: oneTicket })
      .build();
    project.configuration.breakdownApprovers = [{ name: 'Ion Radu', gitHostAccount: 'ionradu' }];

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems.map((problem) => problem.code)).toEqual([
      'breakdown-approver-not-listed',
    ]);
  });
});

describe('an approval by a person who is among the approvers of the Project configuration', () => {
  it.each([
    {
      account: 'the account in the Tracker',
      anaPop: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
    },
    { account: 'the account on the git host', anaPop: { name: 'Ana Pop', account: 'anapop' } },
  ])('is no problem when the person is known by $account', ({ anaPop }) => {
    expect(
      snapshotOf({
        spec: 'approved',
        specApprovedBy: anaPop,
        breakdown: 'approved',
        tickets: oneTicket,
        breakdownApprovedBy: anaPop,
      }).problems,
    ).toEqual([]);
  });
});

describe('an approval in a project whose Project configuration gives no list of approvers', () => {
  it('is not reported, because nobody can say whether the person is on the list', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', breakdown: 'approved', tickets: oneTicket })
      .build();
    delete project.configuration.specApprovers;
    delete project.configuration.breakdownApprovers;

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });
});
