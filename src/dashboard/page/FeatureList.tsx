import { FEATURE_STATUS_NAMES } from '../../core/feature-status.js';
import type { Feature } from '../../core/index.js';

/** Every Feature with its Feature status, as the snapshot gives them. */
export function FeatureList({ features }: { features: readonly Feature[] }) {
  return (
    <ul aria-label="Features" className="features">
      {features.map((feature) => (
        <li key={feature.name}>
          <span className="feature-name">{feature.name}</span>
          <span className="feature-status">{FEATURE_STATUS_NAMES[feature.status]}</span>
        </li>
      ))}
    </ul>
  );
}
