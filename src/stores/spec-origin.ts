import { parseArtifact } from '../conventions/index.js';
import type { SpecFacts } from '../core/index.js';

/**
 * Whether the Spec with this text was extracted from a legacy system or written, as its `Source:`
 * line says. Gives `{}` when the Spec has no readable `Source:` line, so that it can be spread
 * into the facts of the Spec.
 */
export function originOfSpec(text: string): Pick<SpecFacts, 'origin'> {
  const line = parseArtifact(text, 'spec').lines.find((found) => found.kind === 'source');
  return line?.kind === 'source' ? { origin: line.origin } : {};
}
