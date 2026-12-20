import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { fakeApi, featurePageAnswer } from '../fixed-snapshots.js';

beforeEach(() => {
  window.location.hash = '#/feature/payments';
});

async function openPayments(hash = '#/feature/payments') {
  window.location.hash = hash;
  render(<App api={fakeApi([featurePageAnswer()]).api} />);
  return screen.findByRole('region', { name: `Feature ${hash.split('/').pop()}` });
}

describe('the Feature page: the head of the Feature', () => {
  it('shows the Feature status, the marks, the owner and who acts next', async () => {
    const page = await openPayments();
    const head = within(page).getByRole('group', { name: 'Feature head' });
    expect(head).toHaveTextContent('Feature status: Needs info');
    expect(within(head).getByText('Owner: Ana Pop')).toBeInTheDocument();
    expect(within(head).getByText(/Acts next: Question assignee Mara Dan/)).toBeInTheDocument();
    expect(within(head).getByText('Marks: none')).toBeInTheDocument();
  });

  it('shows the marks Blocked and Drift of a Blocked Feature, and what it waits for', async () => {
    const page = await openPayments('#/feature/shipping');
    expect(page).toHaveAccessibleName('Feature shipping');
    const head = within(page).getByRole('group', { name: 'Feature head' });
    expect(within(head).getByText('Marks: Blocked')).toBeInTheDocument();
    const waits = within(head).getByRole('list', { name: 'Waits for' });
    expect(within(waits).getByRole('link', { name: 'payments' })).toHaveAttribute(
      'href',
      '#/feature/payments',
    );
    expect(waits).toHaveTextContent('payments needs shipped');
  });

  it('shows the Features that wait for this one, each opening its Feature page', async () => {
    const page = await openPayments();
    const waited = within(page).getByRole('list', { name: 'Waited for by' });
    expect(within(waited).getByRole('link', { name: 'shipping' })).toHaveAttribute(
      'href',
      '#/feature/shipping',
    );
  });
});

describe('the Feature page: the Spec', () => {
  it('says that an approved Spec was edited since, with who approved it, when and which version', async () => {
    const page = await openPayments();
    const spec = within(page).getByRole('group', { name: 'Spec' });
    expect(spec).toHaveTextContent('Spec status: Draft');
    expect(spec).toHaveTextContent('Approved version 1 by Ana Pop on 2026-12-03');
    expect(spec).toHaveTextContent(
      'Edited since: yes. Current version 2 edited 2026-12-05 by Ana Pop.',
    );
  });

  it('says that a Spec was never approved when it was not', async () => {
    const page = await openPayments('#/feature/shipping');
    expect(within(page).getByRole('group', { name: 'Spec' })).toHaveTextContent('No Spec yet');
  });

  it('links to the Spec and to the record of the Feature in their stores', async () => {
    const page = await openPayments();
    expect(within(page).getByRole('link', { name: 'Open the Spec' })).toHaveAttribute(
      'href',
      'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
    );
    expect(within(page).getByRole('link', { name: 'Open the Feature record' })).toHaveAttribute(
      'href',
      'https://example.atlassian.net/browse/SHOP-1',
    );
  });
});

describe('the Feature page: User stories', () => {
  it('lists the Tickets of each User story with their status and marks one without a Ticket', async () => {
    const page = await openPayments();
    const stories = within(page).getByRole('list', { name: 'User stories' });
    const [first, second] = within(stories).getAllByRole('listitem', { name: /payments\/S/ });
    expect(first).toHaveTextContent('payments/S1');
    expect(within(first!).getByRole('link', { name: 'payments.T1' })).toBeInTheDocument();
    expect(first).toHaveTextContent('payments.T1 in review');
    expect(first).not.toHaveTextContent('No Ticket');
    expect(second).toHaveTextContent('payments/S2');
    expect(second).toHaveTextContent('No Ticket for this User story');
  });
});

describe('the Feature page: Questions', () => {
  it('shows an open and an answered Question with the answer, the person asked and a link', async () => {
    const page = await openPayments();
    const [open, answered] = within(
      within(page).getByRole('list', { name: 'Questions' }),
    ).getAllByRole('listitem');
    expect(open).toHaveTextContent('payments.Q1 open, asked of Mara Dan');
    expect(open).not.toHaveTextContent('Answer');
    expect(answered).toHaveTextContent('payments.Q2 answered, asked of Mara Dan');
    expect(answered).toHaveTextContent('Answer: Cards and bank transfer.');
    expect(within(answered!).getByRole('link', { name: 'Open payments.Q2' })).toHaveAttribute(
      'href',
      expect.stringContaining('example.atlassian.net/browse/'),
    );
  });

  it('says that there are no Questions when there are none', async () => {
    const page = await openPayments('#/feature/customers');
    expect(within(page).getByText('No Questions.')).toBeInTheDocument();
  });
});

describe('the Feature page: Tickets', () => {
  it('shows the status, the blockers, the pull request and the commits of each Ticket', async () => {
    const page = await openPayments();
    const [first, second] = within(
      within(page).getByRole('list', { name: 'Tickets' }),
    ).getAllByRole('listitem', { name: /payments\.T/ });
    expect(first).toHaveTextContent('payments.T1');
    expect(first).toHaveTextContent('in review');
    expect(first).toHaveTextContent('Pull request: payments.T1 Pay by card');
    expect(
      within(first!)
        .getAllByRole('link', { name: 'payments.T1 Pay by card' })
        .map((link) => link.getAttribute('href')),
    ).toContain('https://github.com/acme/shop/pull/1');
    expect(first).toHaveTextContent('Commits: payments.T1 Pay by card');
    expect(first).toHaveTextContent('Blocked by: none');
    expect(second).toHaveTextContent('Blocked by: payments.T1');
    expect(second).toHaveTextContent('Pull request: none');
    expect(second).toHaveTextContent('Commits: none');
  });
});

describe('the list of Features beside the page', () => {
  const list = () => screen.getByRole('complementary', { name: 'Features list' });

  it('groups the Features by Feature status', async () => {
    await openPayments();
    const groups = within(list()).getAllByRole('group');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Needs info',
      'Spec in progress',
      'Breakdown awaiting approval',
    ]);
  });

  it('filters by what is typed in the search', async () => {
    await openPayments();
    fireEvent.change(within(list()).getByRole('searchbox', { name: 'Search Features' }), {
      target: { value: 'ship' },
    });
    const links = within(list()).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['shipping']);
  });

  it('opens a Feature page from the list', async () => {
    await openPayments();
    expect(within(list()).getByRole('link', { name: 'customers' })).toHaveAttribute(
      'href',
      '#/feature/customers',
    );
  });

  it('marks the Feature that is open', async () => {
    await openPayments();
    expect(within(list()).getByRole('link', { name: 'payments' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('puts the cursor in the search when the key / is pressed', async () => {
    await openPayments();
    fireEvent.keyDown(document.body, { key: '/' });
    expect(within(list()).getByRole('searchbox', { name: 'Search Features' })).toHaveFocus();
  });

  it('does not take the key / while the person types in a field', async () => {
    await openPayments();
    const box = within(list()).getByRole('searchbox', { name: 'Search Features' });
    fireEvent.change(box, { target: { value: 'a' } });
    box.focus();
    expect(fireEvent.keyDown(box, { key: '/' })).toBe(true);
  });
});
