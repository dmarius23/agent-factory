/** The width of the widest of the texts, for a column that pads each of them to it. 0 when there are none. */
export function widest(texts: readonly string[]): number {
  return Math.max(0, ...texts.map((text) => text.length));
}
