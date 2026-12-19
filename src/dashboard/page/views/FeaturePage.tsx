import { FEATURE_STATUS_NAMES } from '../../../core/feature-status.js';
import type { ViewProps } from '../address.js';

/** The page of one Feature. This is its frame: later Tickets of the dashboard fill it. */
export function FeaturePage({ answer, params, addressOf }: ViewProps) {
  const { snapshot } = answer;
  const feature = [...snapshot.features, ...snapshot.droppedFeatures].find(
    ({ name }) => name === params.name,
  );
  if (feature === undefined) {
    return (
      <section aria-label="Feature">
        <p role="alert">
          The project has no Feature named {params.name}.{' '}
          <a href={addressOf('board')}>Open the Features.</a>
        </p>
      </section>
    );
  }
  return (
    <section aria-label={`Feature ${feature.name}`}>
      <h2>{feature.name}</h2>
      <p>{feature.title}</p>
      <p>
        Feature status:{' '}
        <span className="feature-status">{FEATURE_STATUS_NAMES[feature.status]}</span>
      </p>
    </section>
  );
}
