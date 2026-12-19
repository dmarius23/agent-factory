import { STORE_NAMES } from './read-project.js';
import type { StoreFreshness } from './read-project.js';
import type { Progress } from './source-registry.js';

/**
 * What the person is told about how old the facts are: when each store was last read, and, for a
 * store whose system limits requests, how old the data it shows is. Printed on the standard error.
 */
export function freshnessLines(freshness: readonly StoreFreshness[]): string[] {
  return freshness.flatMap(({ store, lastRead, limited }) => {
    const name = STORE_NAMES[store];
    const read = lastRead === undefined ? '' : ` Last read ${lastRead}.`;
    if (limited === undefined) return lastRead === undefined ? [] : [`Note: ${name} was last read ${lastRead}.`];
    const retry = limited.retryAt === undefined ? '' : ` It answers again from ${limited.retryAt}.`;
    return [
      `Note: the system of ${name} limits requests, so ${name} shows data that is ${ageOf(limited.ageSeconds)} old.${read}${retry}`,
    ];
  });
}

const WHAT_IS_READ: Record<Progress['store'], string> = {
  tracker: 'Tickets',
  'spec-store': 'pages',
  code: 'pull requests',
};

/** The line for a progress report of a first load: `Read 200 Tickets...`, and `Read 340 Tickets.` at the end. */
export function progressLine({ store, loaded, finished }: Progress): string {
  return `Read ${loaded} ${WHAT_IS_READ[store]}${finished ? '.' : '...'}`;
}

function ageOf(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  return `${Math.round(seconds / 3600)} hours`;
}
