import type { Place } from './types.js';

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
