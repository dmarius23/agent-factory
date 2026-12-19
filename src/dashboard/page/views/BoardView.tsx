import { FEATURE_STATUS_NAMES } from '../../../core/feature-status.js';
import type { ViewProps } from '../address.js';
import { SUMMARY_LABELS, featuresBehind, isSummaryKey } from '../summary.js';

/** The Features, all of them or the ones behind a number of the summary: `#/board?show=blocked`. */
export function BoardView({ answer, query, addressOf }: ViewProps) {
  const key = isSummaryKey(query.show) ? query.show : 'all';
  const features = featuresBehind(answer.snapshot.features, key);
  return (
    <section aria-label={SUMMARY_LABELS[key]}>
      <h2>{SUMMARY_LABELS[key]}</h2>
      {features.length === 0 ? (
        <p>No Feature here.</p>
      ) : (
        <ul aria-label="Features" className="features">
          {features.map((feature) => (
            <li key={feature.name}>
              <a className="feature-name" href={addressOf('feature', { name: feature.name })}>
                {feature.name}
              </a>
              <span className="feature-status">{FEATURE_STATUS_NAMES[feature.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
