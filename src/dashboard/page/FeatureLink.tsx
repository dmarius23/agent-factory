import type { ViewProps } from './address.js';

/** A Feature name that opens its Feature page. Every view writes a Feature name with it. */
export function FeatureLink({
  name,
  addressOf,
}: {
  name: string;
  addressOf: ViewProps['addressOf'];
}) {
  return (
    <a className="feature-name" href={addressOf('feature', { name })}>
      {name}
    </a>
  );
}
