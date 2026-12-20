import type { DriftFinding } from '../../core/index.js';

/** The first seven characters of a commit ID. */
export const shortId = (commit: string): string => commit.slice(0, 7);

/** The day of an instant, in UTC. 'Unknown' when the snapshot has no instant. */
export const dayOf = (instant: string | undefined): string =>
  instant === undefined ? 'Unknown' : instant.slice(0, 10);

/** The message of whatever was thrown. */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The items by key, for the lookups that pages repeat. The key is the ID unless another is given. */
export function indexBy<T extends { id: string }>(items: readonly T[]): Map<string, T>;
export function indexBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T>;
export function indexBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string = (item) => (item as { id: string }).id,
): Map<string, T> {
  return new Map(items.map((item) => [keyOf(item), item]));
}

/** Whether the content of a finding of the drift check has the fields of a drift finding. */
export function isDriftFinding(content: unknown): content is DriftFinding {
  if (typeof content !== 'object' || content === null) return false;
  const found = content as Record<string, unknown>;
  return (
    ['commit', 'message', 'link', 'clear'].every((key) => typeof found[key] === 'string') &&
    Array.isArray(found.files)
  );
}
