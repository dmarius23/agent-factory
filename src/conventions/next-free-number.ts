import { readNumberedId } from './id-forms.js';
import type { NumberedKind } from './types.js';

/**
 * The next free number for an artifact of the given kind: the highest number already used plus
 * one, because a number is never given out twice. IDs of other kinds and text that is no valid ID
 * are ignored.
 *
 * Tickets, Questions and User stories are numbered inside their Feature, so pass the IDs of one
 * Feature only.
 */
export function nextFreeNumber(kind: NumberedKind, usedIds: readonly string[]): number {
  let highest = 0;
  for (const id of usedIds) {
    highest = Math.max(highest, readNumberedId(kind, id)?.number ?? 0);
  }
  return highest + 1;
}
