import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Windowed } from './Windowed.js';
import { visibleRange } from './windowing.js';

describe('which rows of a long list are drawn', () => {
  it.each([
    // items, rowHeight, height, scrollTop, overscan -> [first, end)
    [10, 40, 200, 0, 2, [0, 7]],
    [1000, 40, 200, 0, 2, [0, 7]],
    [1000, 40, 200, 4000, 2, [98, 107]],
    [1000, 40, 200, 39800, 2, [993, 1000]],
    [3, 40, 600, 0, 2, [0, 3]],
    [0, 40, 200, 0, 2, [0, 0]],
  ] as const)(
    '%i rows of %ipx in %ipx scrolled to %i with %i extra draw rows %j',
    (count, rowHeight, height, scrollTop, overscan, expected) => {
      expect(visibleRange({ count, rowHeight, height, scrollTop, overscan })).toEqual(expected);
    },
  );
});

const items = Array.from({ length: 1000 }, (_, index) => `Row ${index}`);
const list = () => (
  <Windowed
    label="Rows"
    items={items}
    rowHeight={40}
    maxHeight={200}
    keyOf={(item) => item}
    renderItem={(item, style) => (
      <div key={item} style={style}>
        {item}
      </div>
    )}
  />
);

describe('a windowed list', () => {
  it('draws only the rows that can be seen, and the room for all of them', () => {
    render(list());

    expect(screen.getByText('Row 0')).toBeInTheDocument();
    expect(screen.queryByText('Row 500')).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Row \d+$/).length).toBeLessThan(15);
    expect(screen.getByRole('region', { name: 'Rows, scrollable' }).firstElementChild).toHaveStyle({
      height: '40000px',
    });
  });

  it('draws the rows that scrolling brings into view, and drops the others', () => {
    render(list());

    fireEvent.scroll(screen.getByRole('region', { name: 'Rows, scrollable' }), {
      target: { scrollTop: 20000 },
    });

    expect(screen.getByText('Row 500')).toBeInTheDocument();
    expect(screen.queryByText('Row 0')).not.toBeInTheDocument();
  });

  it('can be reached with the keyboard, so that the arrow keys scroll it', () => {
    render(list());

    const region = screen.getByRole('region', { name: 'Rows, scrollable' });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('draws a short list whole and without a scroll bar', () => {
    render(
      <Windowed
        label="Few"
        items={['a', 'b', 'c']}
        rowHeight={40}
        maxHeight={200}
        keyOf={(item) => item}
        renderItem={(item, style) => (
          <div key={item} style={style}>
            {item}
          </div>
        )}
      />,
    );

    expect(screen.getAllByText(/^[abc]$/)).toHaveLength(3);
    expect(screen.getByRole('region', { name: 'Few, scrollable' })).toHaveStyle({
      height: '120px',
    });
  });
});
