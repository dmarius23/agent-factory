import type { Feature } from '../../core/index.js';

/** The numbers of the summary. Each one is also the key of the list of Features behind it. */
export const SUMMARY_KEYS = [
  'all',
  'in-build',
  'in-review',
  'shipped',
  'waiting',
  'blocked',
  'drift',
] as const;
export type SummaryKey = (typeof SUMMARY_KEYS)[number];

export const SUMMARY_LABELS: Record<SummaryKey, string> = {
  all: 'Features',
  'in-build': 'In build',
  'in-review': 'In review',
  shipped: 'Shipped',
  waiting: 'Waiting on people',
  blocked: 'Blocked',
  drift: 'With drift',
};

const BEHIND: Record<SummaryKey, (feature: Feature) => boolean> = {
  all: () => true,
  'in-build': (feature) => feature.status === 'in-build',
  'in-review': (feature) => feature.status === 'in-review',
  shipped: (feature) => feature.status === 'shipped',
  waiting: (feature) => feature.actsNext.waitingOn === 'people',
  blocked: (feature) => feature.blocked,
  drift: (feature) => feature.drift,
};

export function isSummaryKey(text: string | undefined): text is SummaryKey {
  return SUMMARY_KEYS.some((key) => key === text);
}

/** The Features behind one number of the summary. The number counts exactly these. */
export function featuresBehind(features: readonly Feature[], key: SummaryKey): Feature[] {
  return features.filter(BEHIND[key]);
}

/** The count of each number of the summary, from the Features of the snapshot. */
export function summaryOf(features: readonly Feature[]): Record<SummaryKey, number> {
  return Object.fromEntries(
    SUMMARY_KEYS.map((key) => [key, featuresBehind(features, key).length]),
  ) as Record<SummaryKey, number>;
}
