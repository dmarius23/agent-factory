import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { fakeApi, traceAnswer } from '../fixed-snapshots.js';

async function view(hash: string) {
  window.location.hash = hash;
  render(<App api={fakeApi([traceAnswer()]).api} />);
  return screen.findByRole('region', { name: 'Traceability' });
}

const rowsOf = (region: HTMLElement) => within(region).getAllByRole('row').slice(1);

describe('the Traceability view of a Feature', () => {
  it('shows the places of a row as columns', async () => {
    const region = await view('#/trace?feature=payments');

    expect(
      within(region)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([
      'Requirement or legacy entry point',
      'User story',
      'Ticket',
      'Commits and pull requests',
    ]);
  });

  it('shows a full chain in one row, each artifact linking to its store', async () => {
    const region = await view('#/trace?feature=payments');

    const row = rowsOf(region)[0] as HTMLElement;
    const links = within(row)
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['REQ-1', 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002'],
      ['payments/S1', 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001'],
      ['payments.T1 Issue invoices', 'https://example.atlassian.net/browse/SHOP-2'],
      ['1a2b3c1 payments.T1 Issue invoices', 'https://github.com/acme/shop/commit/1a2b3c1'],
      ['payments.T1 Issue invoices', 'https://github.com/acme/shop/pull/1'],
    ]);
    expect(within(row).queryByRole('alert')).toBeNull();
  });

  it('flags a User story without a Ticket in the Ticket cell', async () => {
    const region = await view('#/trace?feature=payments');

    const row = rowsOf(region).find((r) => within(r).queryByText('payments/S2')) as HTMLElement;
    const cells = within(row).getAllByRole('cell');
    expect(within(cells[2] as HTMLElement).getByRole('alert').textContent).toContain(
      'No Ticket traces to payments/S2',
    );
  });

  it('flags a Ticket that traces to an unknown User story in the User story cell', async () => {
    const region = await view('#/trace?feature=payments');

    const row = rowsOf(region).find((r) =>
      within(r).queryByRole('link', { name: /^payments\.T2/ }),
    ) as HTMLElement;
    const cells = within(row).getAllByRole('cell');
    expect(within(cells[1] as HTMLElement).getByRole('alert').textContent).toContain('payments/S7');
  });

  it('offers the Features, the one shown marked', async () => {
    const region = await view('#/trace?feature=payments');

    const nav = within(region).getByRole('navigation', { name: 'Features' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('aria-current')]),
    ).toEqual([
      ['payments', 'true'],
      ['customers', null],
    ]);
  });

  it('opens the first Feature when the address names none', async () => {
    const region = await view('#/trace');

    expect(within(region).getByRole('heading', { level: 2 }).textContent).toBe(
      'Traceability of payments',
    );
  });
});

describe('the search of the Traceability view', () => {
  it('shows the chain of a commit in both directions', async () => {
    const region = await view('#/trace?q=1a2b3c1');

    const rows = rowsOf(region);
    expect(rows).toHaveLength(1);
    const cells = within(rows[0] as HTMLElement).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('REQ-1');
    expect(cells[1]).toHaveTextContent('payments/S1');
  });

  it('flags a commit that cites an unknown Ticket in the Ticket cell', async () => {
    const region = await view('#/trace?q=9f8e7d6');

    const cells = within(rowsOf(region)[0] as HTMLElement).getAllByRole('cell');
    expect(within(cells[2] as HTMLElement).getByRole('alert').textContent).toContain('payments.T9');
  });

  it('says so when nothing carries the ID', async () => {
    const region = await view('#/trace?q=payments.T77');

    expect(region).toHaveTextContent('Nothing in the project carries payments.T77.');
  });

  it('moves to the address of the search when it is submitted', async () => {
    const region = await view('#/trace');

    fireEvent.change(within(region).getByRole('searchbox', { name: 'Search by ID or commit' }), {
      target: { value: 'REQ-2' },
    });
    fireEvent.submit(within(region).getByRole('search'));

    expect(window.location.hash).toBe('#/trace?q=REQ-2');
  });
});
