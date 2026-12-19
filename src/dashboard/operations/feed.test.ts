import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import type { InventedProject } from '../../core/index.js';
import { diffSnapshots } from './feed.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const AT = '2026-12-01T10:05:00.000Z';
const snapshot = (project: InventedProject) => buildProjectSnapshot({ ...project, now: NOW });

describe('the feed: what differs between two snapshots', () => {
  it('says nothing when the snapshots are the same', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();
    expect(diffSnapshots(snapshot(project), snapshot(project), AT)).toEqual([]);
  });

  it('says that a Ticket changed status', () => {
    const before = inventProject()
      .feature('payments', { spec: 'approved', breakdown: 'approved', tickets: [{}] })
      .build();
    const after = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['open-pull-request'] }],
      })
      .build();
    expect(diffSnapshots(snapshot(before), snapshot(after), AT)).toEqual([
      {
        kind: 'ticket-status',
        at: AT,
        feature: 'payments',
        ticket: 'payments.T1',
        from: 'ready-for-agent',
        to: 'in-review',
        text: 'payments.T1 changed from ready-for-agent to in-review',
      },
    ]);
  });

  it('says that a Spec was approved', () => {
    const before = inventProject().feature('payments', { spec: 'submitted' }).build();
    const after = inventProject().feature('payments', { spec: 'approved' }).build();
    expect(diffSnapshots(snapshot(before), snapshot(after), AT)).toEqual([
      {
        kind: 'spec-approved',
        at: AT,
        feature: 'payments',
        text: 'The Spec of payments was approved by Ana Pop',
      },
    ]);
  });

  it('says that a Feature became Blocked', () => {
    const before = inventProject()
      .feature('customers', { spec: 'approved' })
      .feature('payments', { spec: 'approved', dependsOn: ['customers@spec-approved'] })
      .build();
    const after = inventProject()
      .feature('customers', { spec: 'written' })
      .feature('payments', { spec: 'approved', dependsOn: ['customers@spec-approved'] })
      .build();
    expect(diffSnapshots(snapshot(before), snapshot(after), AT)).toEqual([
      {
        kind: 'feature-blocked',
        at: AT,
        feature: 'payments',
        text: 'payments became Blocked',
      },
    ]);
  });

  it('does not say anything about a Feature that is new, and does not say Unblocked', () => {
    const before = inventProject().feature('payments', { spec: 'approved' }).build();
    const after = inventProject()
      .feature('payments', { spec: 'approved' })
      .feature('shipping', { spec: 'written' })
      .build();
    expect(diffSnapshots(snapshot(before), snapshot(after), AT)).toEqual([]);
  });
});
