import type { Feature } from '../../../../core/index.js';

export type SpecStatus = 'none' | 'draft' | 'awaiting-approval' | 'approved';

export const SPEC_STATUS_NAMES: Record<SpecStatus, string> = {
  none: 'No Spec yet',
  draft: 'Draft',
  'awaiting-approval': 'Awaiting approval',
  approved: 'Approved',
};

/** Whether the Spec is a draft, awaits approval or is approved, read off the snapshot of the Feature. */
export function specStatusOf(feature: Feature): SpecStatus {
  if (feature.spec === undefined && feature.specApproval === undefined) return 'none';
  if (feature.specApproval?.ofCurrentVersion === true) return 'approved';
  return feature.status === 'spec-awaiting-approval' ? 'awaiting-approval' : 'draft';
}
