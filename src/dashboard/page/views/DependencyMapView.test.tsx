import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fakeApi, mapAnswer } from '../fixed-snapshots.js';
import { DependencyMapView } from './DependencyMapView.js';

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

const addressOf = (
  id: string,
  params: Record<string, string> = {},
  query: Record<string, string> = {},
) =>
  `#/${id}${params.name ? `/${params.name}` : ''}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ''}`;

function draw(query: Record<string, string> = {}) {
  render(
    <DependencyMapView
      answer={mapAnswer()}
      api={fakeApi([mapAnswer()]).api}
      addressOf={addressOf}
      params={{}}
      query={query}
    />,
  );
  return screen.getByRole('list', { name: 'Dependencies' });
}
const lines = (list: HTMLElement) =>
  within(list)
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

describe('the dependency map view', () => {
  it('draws the Features as boxes in the map', async () => {
    draw();

    const map = screen.getByLabelText('Map of the Features');
    expect(within(map).getByText('customers')).toBeInTheDocument();
    expect(within(map).getByText('payments')).toBeInTheDocument();
  });

  it('writes each dependency with the stage on its arrow and whether it is met', () => {
    expect(lines(draw())).toContain('invoices waits for payments at spec-approved: met');
    expect(lines(screen.getByRole('list', { name: 'Dependencies' }))).toContain(
      'shipping waits for payments at shipped: not met',
    );
  });

  it('names the Feature that holds up the most others', () => {
    draw();

    expect(screen.getByText('Holds up the most others: payments (2)')).toBeInTheDocument();
  });

  it('flags a circle of dependencies', () => {
    draw();

    expect(screen.getByRole('alert', { name: 'Circle of dependencies' })).toHaveTextContent(
      'alpha, beta',
    );
  });

  it('flags a dependency on an unknown Feature', () => {
    const list = draw();

    expect(lines(list)).toContain('orphan waits for ghost at shipped: unknown Feature');
    expect(screen.getByRole('alert', { name: 'Unknown Feature' })).toHaveTextContent(
      'ghost, named by orphan',
    );
  });

  it('shows only what the picked Feature waits for and what waits for it', () => {
    const list = draw({ pick: 'invoices' });

    expect(lines(list)).toEqual([
      'invoices waits for payments at spec-approved: met',
      'invoices waits for customers at shipped: met',
    ]);
  });

  it('offers to pick a Feature and to show them all again', () => {
    draw({ pick: 'payments' });

    expect(screen.getByRole('link', { name: 'Show all Features' })).toHaveAttribute(
      'href',
      '#/map',
    );
    expect(screen.getByRole('link', { name: 'Pick reports' })).toHaveAttribute(
      'href',
      '#/map?pick=reports',
    );
  });

  it('searches the map', () => {
    const list = draw();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the map' }), {
      target: { value: 'invoice' },
    });

    expect(lines(list)).toEqual(['invoices waits for payments at spec-approved: met']);
  });

  it('hides shipped Features', () => {
    const list = draw();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Hide shipped Features' }));

    expect(lines(list).join('\n')).not.toContain('customers');
  });

  it('filters by Feature status', () => {
    const list = draw();

    fireEvent.click(screen.getByRole('checkbox', { name: 'In build' }));

    expect(lines(list)).toEqual([]);
    expect(screen.getByText('No dependency here.')).toBeInTheDocument();
  });
});
