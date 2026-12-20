import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { fakeApi, shopAnswer, ticketBoardAnswer } from '../fixed-snapshots.js';

beforeEach(() => {
  window.location.hash = '#/tickets';
});

async function board(answer = ticketBoardAnswer(), hash = '#/tickets') {
  window.location.hash = hash;
  render(<App api={fakeApi([answer]).api} />);
  return screen.findByRole('region', { name: 'Ticket board' });
}

const column = (region: HTMLElement, name: string) =>
  within(region).getByRole('list', { name: `Tickets ${name}` });

describe('the Ticket board', () => {
  it('has a Feature picker with All and each Feature, set to the Feature of the address', async () => {
    const region = await board(ticketBoardAnswer(), '#/tickets?feature=customers');

    const picker = within(region).getByRole('combobox', { name: 'Feature' });
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All', 'payments', 'customers']);
    expect(picker).toHaveValue('customers');
  });

  it('sets ?feature= to the Feature chosen and clears it for All', async () => {
    const region = await board();
    const picker = within(region).getByRole('combobox', { name: 'Feature' });
    expect(picker).toHaveValue('');

    fireEvent.change(picker, { target: { value: 'payments' } });
    expect(window.location.hash).toBe('#/tickets?feature=payments');

    fireEvent.change(picker, { target: { value: '' } });
    expect(window.location.hash).toBe('#/tickets');
  });

  it('has one column for each Ticket status, in the order of the work', async () => {
    const region = await board();

    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual([
      'needs-triage',
      'needs-info',
      'ready-for-agent',
      'ready-for-human',
      'in build',
      'in review',
      'done',
      'wontfix',
    ]);
  });

  it('puts each Ticket of every Feature in the column of its Ticket status', async () => {
    const region = await board();

    const ids = (name: string) =>
      within(column(region, name))
        .queryAllByRole('listitem')
        .map((card) => within(card).getByText(/^(payments|customers)\.T\d/).textContent);
    expect({
      'needs-info': ids('needs-info'),
      'ready-for-agent': ids('ready-for-agent'),
      'ready-for-human': ids('ready-for-human'),
      'in build': ids('in build'),
      'in review': ids('in review'),
      done: ids('done'),
      wontfix: ids('wontfix'),
    }).toEqual({
      'needs-info': ['customers.T1'],
      'ready-for-agent': ['payments.T2', 'payments.T4'],
      'ready-for-human': ['customers.T2'],
      'in build': ['customers.T3'],
      'in review': ['payments.T3'],
      done: ['payments.T1'],
      wontfix: ['customers.T4'],
    });
  });

  it('shows on each card its Feature, assignee, blocker and pull request', async () => {
    const region = await board();

    const [card] = within(column(region, 'in review')).getAllByRole('listitem');
    expect(within(card as HTMLElement).getByRole('link', { name: 'payments' })).toHaveAttribute(
      'href',
      '#/feature/payments',
    );
    expect(card).toHaveTextContent('Assignee: Ion Radu');
    expect(within(card as HTMLElement).getByRole('link', { name: 'Pull request' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1',
    );

    const blocked = within(column(region, 'ready-for-agent')).getAllByRole('listitem')[1];
    expect(blocked).toHaveTextContent('Blocked by payments.T3');
    expect(blocked).toHaveTextContent('Assignee: nobody');
    expect(blocked).toHaveTextContent('No pull request');
  });

  it('marks the Tickets that can start now, and only those', async () => {
    const region = await board();

    const marked = within(region)
      .getAllByRole('listitem')
      .filter((card) => within(card).queryByText('Can start now') !== null)
      .map((card) => within(card).getByText(/^(payments|customers)\.T\d/).textContent);
    expect(marked).toEqual(['payments.T2', 'customers.T2']);
  });

  it('shows one Feature when the address names it, and says which', async () => {
    const region = await board(ticketBoardAnswer(), '#/tickets?feature=customers');

    expect(
      within(region)
        .getAllByRole('listitem')
        .map((card) => within(card).getByText(/^(payments|customers)\.T\d/).textContent),
    ).toEqual(['customers.T1', 'customers.T2', 'customers.T3', 'customers.T4']);
    expect(within(region).getByRole('link', { name: 'All Features' })).toHaveAttribute(
      'href',
      '#/tickets',
    );
  });

  it('says that no Feature has this name', async () => {
    const region = await board(ticketBoardAnswer(), '#/tickets?feature=nothing');

    expect(within(region).getByRole('alert')).toHaveTextContent('no Feature named nothing');
  });

  it('draws an Unknown column only when a Ticket is Unknown', async () => {
    const region = await board();
    expect(within(region).queryByRole('heading', { name: 'Unknown' })).toBeNull();
  });

  it('offers no way to move a Ticket: no button, no drag', async () => {
    const region = await board();

    expect(within(region).queryAllByRole('button')).toEqual([]);
    expect(region.querySelectorAll('[draggable="true"]')).toHaveLength(0);
  });

  it('says that there is no Ticket in an empty column', async () => {
    const region = await board(shopAnswer());

    expect(within(region).getAllByText('No Ticket')).toHaveLength(8);
  });
});

describe('the feed of changes', () => {
  it('says that nothing changed yet when the feed is empty', async () => {
    const region = await board();

    expect(
      within(region).getByText('Nothing has changed since the dashboard was started.'),
    ).toBeInTheDocument();
  });

  it('lists the changes, newest first, each with its time and its Feature', async () => {
    const region = await board(
      ticketBoardAnswer([
        {
          kind: 'feature-blocked',
          at: '2026-12-01T10:10:00.000Z',
          feature: 'payments',
          text: 'payments became Blocked',
        },
        {
          kind: 'ticket-status',
          at: '2026-12-01T10:05:00.000Z',
          feature: 'payments',
          ticket: 'payments.T3',
          from: 'in-build',
          to: 'in-review',
          text: 'payments.T3 changed from in-build to in-review',
        },
      ]),
    );

    const feed = within(region).getByRole('list', {
      name: 'Changes since the dashboard was started',
    });
    expect(
      within(feed)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '10:10:00 UTC payments became Blocked',
      '10:05:00 UTC payments.T3 changed from in-build to in-review',
    ]);
    expect(within(feed).getByRole('link', { name: 'payments became Blocked' })).toHaveAttribute(
      'href',
      '#/feature/payments',
    );
  });
});
