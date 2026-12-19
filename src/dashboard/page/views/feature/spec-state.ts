import type { Feature } from '../../../../core/index.js';

export type SpecState = 'none' | 'draft' | 'awaiting-approval' | 'approved';

export const SPEC_STATE_NAMES: Record<SpecState, string> = {
  none: 'No Spec yet',
  draft: 'Draft',
  'awaiting-approval': 'Awaiting approval',
  approved: 'Approved',
};

/** Whether the Spec is a draft, awaits approval or is approved, read off the snapshot of the Feature. */
export function specStateOf(feature: Feature): SpecState {
  if (feature.spec === undefined && feature.specApproval === undefined) return 'none';
  if (feature.specApproval?.ofCurrentVersion === true) return 'approved';
  return feature.status === 'spec-awaiting-approval' ? 'awaiting-approval' : 'draft';
}

/** The day of an instant, in UTC. */
export const dayOf = (instant: string): string => instant.slice(0, 10);
