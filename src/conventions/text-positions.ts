import type { Place } from './types.js';

/** What opens a list item in markdown, to build patterns from: a bullet or a number, then space. */
export const LIST_MARKER = '(?:[-*+]|\\d+[.)])[^\\S\\n]+';

/** The place of `length` characters that start at `offset` in `text`. */
export function placeOf(text: string, offset: number, length: number): Place {
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  const column = offset - (before.lastIndexOf('\n') + 1) + 1;
  return { line, column, length };
}

/** The first line that is not empty, without the spaces around it, and where it starts in `text`. */
export function firstLineOf(text: string): { content: string; offset: number } {
  const offset = text.search(/\S/);
  if (offset === -1) {
    return { content: '', offset: 0 };
  }
  const end = text.indexOf('\n', offset);
  return { content: text.slice(offset, end === -1 ? undefined : end).trimEnd(), offset };
}

/** Orders what was found in a text by where it stands. */
export function byPlace(one: { place: Place }, other: { place: Place }): number {
  return one.place.line - other.place.line || one.place.column - other.place.column;
}
