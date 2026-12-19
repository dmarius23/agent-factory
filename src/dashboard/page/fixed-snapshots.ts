import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import type { ProjectSnapshot } from '../../core/index.js';
import type { SnapshotAnswer } from '../operations/snapshot.js';

const NOW = new Date('2026-12-01T10:00:00Z');

/** A fixed snapshot of an invented shop, for the tests of the views. Later views add their own states here. */
export function shopSnapshot(): ProjectSnapshot {
  return buildProjectSnapshot({
    ...inventProject()
      .feature('customers', { title: 'Customer accounts', spec: 'approved' })
      .feature('payments', { title: 'Invoices and payments', spec: 'submitted' })
      .feature('shipping', { title: 'Shipping', spec: 'written', questions: [{ open: true }] })
      .build(),
    now: NOW,
  });
}

/** What the Snapshot operation answers for the invented shop. */
export function shopAnswer(version = '1.2.3'): Extract<SnapshotAnswer, { ok: true }> {
  return { ok: true, version, snapshot: shopSnapshot(), driftSetUp: true, warnings: [] };
}
