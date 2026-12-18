import type { FeatureStatus } from './snapshot.js';

/** The name of each Feature status as people read it, in the words of the glossary. */
export const FEATURE_STATUS_NAMES: Readonly<Record<FeatureStatus, string>> = {
  'needs-info': 'Needs info',
  'spec-in-progress': 'Spec in progress',
  'spec-awaiting-approval': 'Spec awaiting approval',
  'breakdown-awaiting-approval': 'Breakdown awaiting approval',
};

/** What the Feature status of one Feature is worked out from. */
export interface FeatureStanding {
  /** Whether a Question of the Feature is open. */
  questionOpen: boolean;
  specExists: boolean;
  specSubmitted: boolean;
  /** Whether the current version of the Spec is approved. */
  specApproved: boolean;
}

/**
 * The Feature status: the first row of the table in the Spec of `core` that applies. The rows
 * reach as far as the approval of the Spec.
 */
export function featureStatusOf(standing: FeatureStanding): FeatureStatus {
  if (!standing.specApproved && standing.questionOpen) return 'needs-info';
  if (!standing.specExists || !standing.specSubmitted) return 'spec-in-progress';
  if (!standing.specApproved) return 'spec-awaiting-approval';
  return 'breakdown-awaiting-approval';
}
