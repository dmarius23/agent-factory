import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { boardAnswer, fakeApi, sampleAnswer, unknownStatusAnswer } from '../fixed-snapshots.js';

beforeEach(() => {
  window.location.hash = '#/board';
});

const board = async (answer = boardAnswer()) => {
  render(<App api={fakeApi([answer]).api} />);
  return screen.findByRole('region', { name: 'Pipeline board' });
};
const column = (name: string) => screen.getByRole('region', { name: `Column ${name}` });
const cardsOf = (name: string) =>
  within(column(name))
    .queryAllByRole('article')
    .map((card) => within(card).getByRole('link', { name: /^[a-z-]+$/ }).textContent);
const card = (feature: string) =>
  within(screen.getByRole('region', { name: 'Pipeline board' }))
    .getAllByRole('article')
    .find((article) => within(article).queryByRole('link', { name: feature }) !== null)!;
const choose = async (label: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
  await act(async () => undefined);
};
const shown = () =>
  within(screen.getByRole('region', { name: 'Pipeline board' }))
    .queryAllByRole('article')
    .map((article) => within(article).getAllByRole('link')[0]?.textContent)
    .sort();

describe('the columns', () => {
  it('are one for each Feature status, in the order of the pipeline', async () => {
    await board();

    expect(
      within(screen.getByRole('region', { name: 'Pipeline board' }))
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      'Needs info',
      'Spec in progress',
      'Spec awaiting approval',
      'Breakdown awaiting approval',
      'Ready for agents',
      'In build',
      'In review',
      'Shipped',
    ]);
  });

  it.each([
    ['Needs info', ['shipping']],
    ['Spec in progress', ['returns']],
    ['Spec awaiting approval', ['payments']],
    ['Breakdown awaiting approval', ['customers']],
    ['Ready for agents', []],
    ['In build', ['basket']],
    ['In review', []],
    ['Shipped', []],
  ])('hold the cards of %s', async (name, features) => {
    await board();

    expect(cardsOf(name)).toEqual(features);
  });

  it('have an Unknown column when a Feature has the Feature status Unknown', async () => {
    await board(unknownStatusAnswer());

    expect(screen.getAllByRole('heading', { level: 3 }).at(-1)).toHaveTextContent('Unknown');
    expect(cardsOf('Unknown')).toEqual(['customers']);
  });

  it('have no Unknown column when no Feature has the Feature status Unknown', async () => {
    await board();

    expect(screen.queryByRole('region', { name: 'Column Unknown' })).toBeNull();
  });
});

describe('a card', () => {
  it('shows the owner, who acts next, the Tickets done out of the total and the open Questions', async () => {
    await board();

    const basket = card('basket');
    expect(within(basket).getByText('Owner: Ion Radu')).toBeInTheDocument();
    expect(within(basket).getByText('Next: Ion Radu (Feature owner)')).toBeInTheDocument();
    expect(within(basket).getByText('Tickets: 1 of 2 done')).toBeInTheDocument();
    expect(within(basket).getByText('Open Questions: 0')).toBeInTheDocument();
    expect(within(card('shipping')).getByText('Open Questions: 1')).toBeInTheDocument();
    expect(
      within(card('shipping')).getByText('Next: Ana Pop (Question assignee)'),
    ).toBeInTheDocument();
  });

  it('names the role when no person is known', async () => {
    const answer = boardAnswer();
    const feature = answer.snapshot.features.find((f) => f.name === 'payments')!;
    feature.actsNext = { waitingOn: 'people', actors: [{ role: 'reviewer' }] };
    delete feature.owner;
    await board(answer);

    expect(within(card('payments')).getByText('Owner: Unknown')).toBeInTheDocument();
    expect(within(card('payments')).getByText('Next: Reviewer')).toBeInTheDocument();
  });

  it('shows the mark Drift, and no mark on a Feature without one', async () => {
    await board();

    expect(within(card('basket')).getByText('Drift')).toBeInTheDocument();
    expect(within(card('customers')).queryByText('Drift')).toBeNull();
    expect(within(card('customers')).queryByText('Blocked')).toBeNull();
  });

  it('shows the mark Blocked and says which Feature and which stage it waits for', async () => {
    await board();

    const returns = card('returns');
    expect(within(returns).getByText('Blocked')).toBeInTheDocument();
    expect(within(returns).getByText('Waits for payments at spec-approved')).toBeInTheDocument();
  });

  it('leads from the Feature name to the address of its Feature page', async () => {
    await board();

    expect(within(card('payments')).getByRole('link', { name: 'payments' })).toHaveAttribute(
      'href',
      '#/feature/payments',
    );
  });
});

describe('the rail of what waits on people', () => {
  it('lists, by person, the Features that wait for them and what is asked', async () => {
    await board();

    const rail = screen.getByRole('complementary', { name: 'Waiting on people' });
    expect(
      within(rail)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Ana Pop', 'Ion Radu']);
    expect(
      within(within(rail).getByRole('list', { name: 'Waiting on Ana Pop' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'customers: Feature owner',
      'payments: Spec approver',
      'shipping: Question assignee',
    ]);
    expect(
      within(within(rail).getByRole('list', { name: 'Waiting on Ion Radu' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['basket: Feature owner']);
  });

  it('does not list a Blocked Feature, nor a Dropped one', async () => {
    await board();

    const rail = screen.getByRole('complementary', { name: 'Waiting on people' });
    expect(within(rail).queryByText(/returns/)).toBeNull();
    expect(within(rail).queryByText(/vouchers/)).toBeNull();
  });

  it('says so when nothing waits on people', async () => {
    const answer = boardAnswer();
    answer.snapshot.features = [];
    await board(answer);

    expect(screen.getByRole('complementary', { name: 'Waiting on people' })).toHaveTextContent(
      'Nothing waits on people.',
    );
  });
});

describe('the filters', () => {
  it('show all Features without a filter', async () => {
    await board();

    expect(shown()).toEqual(['basket', 'customers', 'payments', 'returns', 'shipping']);
  });

  it('keep the Features of one owner', async () => {
    await board();

    await choose('Owner', 'Ion Radu');

    expect(shown()).toEqual(['basket', 'payments']);
  });

  it('keep the Features on which one person acts next', async () => {
    await board();

    await choose('Acts next', 'Ion Radu');

    expect(shown()).toEqual(['basket']);
  });

  it.each([
    ['Blocked', ['returns']],
    ['Drift', ['basket']],
  ])('keep the Features with the mark %s', async (mark, features) => {
    await board();

    await choose('Mark', mark.toLowerCase());

    expect(shown()).toEqual(features);
  });

  it('combine, and say so when no Feature is left', async () => {
    await board();

    await choose('Owner', 'Ion Radu');
    await choose('Mark', 'blocked');

    expect(shown()).toEqual([]);
    expect(screen.getByText('No Feature matches these filters.')).toBeInTheDocument();
  });

  it('are in the address, so that a link keeps them', async () => {
    await board();

    await choose('Owner', 'Ion Radu');

    expect(window.location.hash).toBe('#/board?owner=Ion+Radu');
  });

  it('are set from the address', async () => {
    window.location.hash = '#/board?mark=blocked';
    await board();

    expect(shown()).toEqual(['returns']);
    expect(screen.getByLabelText('Mark')).toHaveValue('blocked');
  });
});

describe('the Dropped Features', () => {
  it('are hidden unless the person asks for them', async () => {
    await board();

    expect(screen.queryByRole('region', { name: 'Column Dropped' })).toBeNull();
    expect(screen.queryByText('vouchers')).toBeNull();
  });

  it('are shown in a column of their own when the person asks', async () => {
    await board();

    await act(async () => screen.getByLabelText('Show dropped Features').click());
    await act(async () => undefined);

    expect(cardsOf('Dropped')).toEqual(['vouchers']);
  });
});

describe('the numbers of the summary', () => {
  it.each([
    ['Blocked', ['returns']],
    ['In build', ['basket']],
    ['Waiting on people', ['basket', 'customers', 'payments', 'returns', 'shipping']],
  ])('open the board filtered to %s', async (label, features) => {
    await board();

    const link = screen.getByRole('link', { name: new RegExp(`${label}$`) });
    await act(async () => link.click());
    await act(async () => undefined);

    expect(shown()).toEqual(features);
  });

  it('open the board of the sample project filtered to Shipped', async () => {
    render(<App api={fakeApi([sampleAnswer()]).api} />);

    const link = await screen.findByRole('link', { name: /Shipped$/ });
    await act(async () => link.click());
    await act(async () => undefined);

    expect(shown()).toEqual(['reviews']);
  });
});
