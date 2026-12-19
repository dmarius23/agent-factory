import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LARGE_FEATURES, TICKETS_PER_FEATURE, largeAnswer } from './large-snapshots.js';
import { addressOf } from './address.js';
import { ROUTES } from './routes.js';
import { BoardView } from './views/BoardView.js';
import { DependencyMapView } from './views/DependencyMapView.js';
import { TicketBoard } from './views/TicketBoard.js';
import { fakeApi } from './fixed-snapshots.js';

const answer = largeAnswer();
const props = (query: Record<string, string> = {}) => ({
  answer,
  params: {},
  query,
  addressOf: (id: string, params?: Record<string, string>, q?: Record<string, string>) =>
    addressOf(id, params, q, ROUTES),
  api: fakeApi().api,
});

beforeAll(() => {
  // React Flow measures its box; jsdom has no layout.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
      constructor(public transform?: string) {}
    },
  );
});

beforeEach(() => {
  window.location.hash = '';
});

describe('the fixed large project', () => {
  it('has several hundred Features and a few thousand Tickets, the same on every call', () => {
    expect(answer.snapshot.features).toHaveLength(LARGE_FEATURES);
    expect(answer.snapshot.features.flatMap((feature) => feature.tickets)).toHaveLength(
      LARGE_FEATURES * TICKETS_PER_FEATURE,
    );
    expect(largeAnswer().snapshot.features[7]).toEqual(answer.snapshot.features[7]);
  });
});

describe('the pipeline board of a large project', () => {
  it('draws only the cards that can be seen in each column', () => {
    render(<BoardView {...props()} />);

    expect(screen.getAllByRole('article').length).toBeLessThan(60);
    const column = screen.getByRole('region', { name: 'Column Spec in progress' });
    expect(within(column).getAllByRole('article').length).toBeLessThan(15);
  });

  it('draws the later cards of a column when it is scrolled', () => {
    render(<BoardView {...props()} />);
    const column = screen.getByRole('region', { name: 'Column Spec in progress' });
    const list = within(column).getByRole('region', {
      name: 'Features Spec in progress, scrollable',
    });
    const before = within(column).getAllByRole('article')[0]?.textContent;

    fireEvent.scroll(list, { target: { scrollTop: 8000 } });

    expect(within(column).getAllByRole('article')[0]?.textContent).not.toBe(before);
  });
});

describe('the Ticket board of a large project', () => {
  it('draws only the Tickets that can be seen in each column', () => {
    render(<TicketBoard {...props()} />);

    expect(screen.getAllByRole('listitem').length).toBeLessThan(150);
    const column = screen.getByRole('region', { name: 'Tickets done, scrollable' });
    expect(within(column).getAllByRole('listitem').length).toBeLessThan(20);
  });

  it('draws the later Tickets of a column when it is scrolled', () => {
    render(<TicketBoard {...props()} />);
    const list = screen.getByRole('region', { name: 'Tickets done, scrollable' });
    const before = within(list).getAllByRole('listitem')[0]?.textContent;

    fireEvent.scroll(list, { target: { scrollTop: 20000 } });

    expect(within(list).getAllByRole('listitem')[0]?.textContent).not.toBe(before);
  });
});

describe('the dependency map of a large project', () => {
  it('lists only the dependencies that can be seen', () => {
    render(<DependencyMapView {...props()} />);

    const dependencies = screen.getByRole('region', { name: 'Dependencies, scrollable' });
    expect(within(dependencies).getAllByRole('listitem').length).toBeLessThan(30);
    const picks = screen.getByRole('region', { name: 'Pick a Feature, scrollable' });
    expect(within(picks).getAllByRole('listitem').length).toBeLessThan(30);
  });
});
