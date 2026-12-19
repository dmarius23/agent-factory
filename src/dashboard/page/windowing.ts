/** The rows of a long list that are drawn: from `first` up to, and not including, `end`. */
export function visibleRange(input: {
  count: number;
  rowHeight: number;
  /** The height of the part of the list that can be seen. */
  height: number;
  scrollTop: number;
  /** How many rows are drawn beyond each edge, so that scrolling does not show blanks. */
  overscan: number;
}): [first: number, end: number] {
  const { count, rowHeight, height, scrollTop, overscan } = input;
  const top = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const seen = Math.ceil(height / rowHeight);
  return [Math.max(0, top - overscan), Math.min(count, top + seen + overscan)];
}
