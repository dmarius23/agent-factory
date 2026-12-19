import { Fragment, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { visibleRange } from './windowing.js';

/**
 * A long list that draws only the rows that can be seen. Every row has the same height, so the
 * list holds the room of all of them and positions the ones it draws. The region can be reached
 * with the keyboard, and the arrow keys, Page Up, Page Down, Home and End scroll it.
 */
export function Windowed<T>({
  label,
  items,
  rowHeight,
  maxHeight = 600,
  overscan = 3,
  keyOf,
  renderItem,
  as: Container = 'div',
}: {
  /** The name of the list. The region that scrolls it is named "<label>, scrollable". */
  label: string;
  items: readonly T[];
  rowHeight: number;
  /** The most height the list takes; a shorter list takes the height of its rows. */
  maxHeight?: number;
  overscan?: number;
  keyOf: (item: T) => string;
  /** Draws a row. It must put `style` on its element, which places the row. */
  renderItem: (item: T, style: CSSProperties) => ReactElement;
  /** `ul` when the rows are `li`. */
  as?: 'div' | 'ul';
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const height = Math.min(items.length * rowHeight, maxHeight);
  const [first, end] = visibleRange({
    count: items.length,
    rowHeight,
    height,
    scrollTop,
    overscan,
  });
  return (
    <div
      role="region"
      aria-label={`${label}, scrollable`}
      tabIndex={0}
      className="windowed"
      style={{ height, overflowY: 'auto' }}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <Container
        {...(Container === 'ul' ? { 'aria-label': label } : {})}
        style={{
          position: 'relative',
          height: items.length * rowHeight,
          margin: 0,
          padding: 0,
          listStyle: 'none',
        }}
      >
        {items.slice(first, end).map((item, offset) => (
          <Fragment key={keyOf(item)}>
            {renderItem(item, {
              position: 'absolute',
              top: (first + offset) * rowHeight,
              left: 0,
              right: 0,
              height: rowHeight,
              boxSizing: 'border-box',
              overflow: 'auto',
            })}
          </Fragment>
        ))}
      </Container>
    </div>
  );
}
