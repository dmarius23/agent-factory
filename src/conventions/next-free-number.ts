/** The kinds of artifact that are numbered: inside their Feature, or across the project for Requirements. */
export type NumberedKind = 'ticket' | 'question' | 'user-story' | 'requirement';

const NUMBER_IN_ID: Record<NumberedKind, RegExp> = {
  ticket: /^[a-z][a-z0-9-]*\.T(\d{1,15})$/,
  question: /^[a-z][a-z0-9-]*\.Q(\d{1,15})$/,
  'user-story': /^(?:[a-z][a-z0-9-]*\/)?S(\d{1,15})$/,
  requirement: /^REQ-(\d{1,15})$/,
};

/**
 * The next free number for an artifact of the given kind: the highest number already used plus
 * one, because a number is never given out twice. IDs of other kinds are ignored.
 *
 * Tickets, Questions and User stories are numbered inside their Feature, so pass the IDs of one
 * Feature only.
 */
export function nextFreeNumber(kind: NumberedKind, usedIds: readonly string[]): number {
  let highest = 0;
  for (const id of usedIds) {
    const digits = NUMBER_IN_ID[kind].exec(id)?.[1];
    highest = Math.max(highest, Number(digits ?? 0));
  }
  return highest + 1;
}
