import type { ProjectSnapshot } from '../core/index.js';

/** The names of the sources as people read them. */
const SOURCE_NAMES = {
  tracker: 'the Tracker',
  'spec-store': 'the Spec store',
  approvals: 'the approvals',
  code: 'the code',
} as const;

/** One line for each source that could not be read, with the reason it gave. None when all were read. */
export function unreadableSourceLines(snapshot: ProjectSnapshot): string[] {
  return snapshot.sources.flatMap((reading) =>
    reading.read
      ? []
      : [
          `Note: ${SOURCE_NAMES[reading.source]} could not be read: ${reading.reason} What needs it shows Unknown.`,
        ],
  );
}
