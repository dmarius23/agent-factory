import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { approvalAnswer, fakeApi, sessionAnswer, sourcesRead } from '../fixed-snapshots.js';
import { buildProjectSnapshot, inventProject } from '../../../core/index.js';

const ANA = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' } as const;

async function open(
  signedInAs: Parameters<typeof sessionAnswer>[0] = { signedInAs: [ANA] },
  answer = approvalAnswer(),
) {
  window.location.hash = '#/inbox';
  const fake = fakeApi([answer], {}, undefined, sessionAnswer(signedInAs));
  render(<App api={fake.api} />);
  const region = await screen.findByRole('region', { name: 'Inbox' });
  await waitFor(() => expect(within(region).queryByText(/Reading who you are/)).toBeNull());
  return { region, calls: fake.calls };
}

beforeEach(() => {
  window.location.hash = '';
});

describe('the Inbox view', () => {
  it('is in the navigation', async () => {
    await open();
    expect(screen.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '#/inbox');
  });

  it('shows what waits for the person first, before the groups', async () => {
    const { region } = await open();
    const headings = within(region)
      .getAllByRole('heading')
      .map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(['Inbox', 'Waiting for you', 'Spec approvers']);
  });

  it('lists the items for the person, each saying what is asked', async () => {
    const { region } = await open();
    const mine = within(region).getByRole('list', { name: 'Waiting for you' });
    const asks = within(mine)
      .getAllByRole('listitem')
      .map((item) => item.getAttribute('data-ask'))
      .filter((ask) => ask !== null);
    expect(asks).toEqual([
      'Approve version 2 of the Spec of payments, or request changes.',
      'Approve version 1 of the Spec of customers, or request changes.',
      'Approve the breakdown of basket.',
      'Finish the Spec of shipping.',
    ]);
  });

  it('offers Approve and Request changes for a Spec that waits for the person', async () => {
    const { region } = await open();
    const item = within(region)
      .getAllByRole('listitem')
      .find((li) => li.getAttribute('data-ask')?.includes('Spec of payments'));
    const group = await within(item as HTMLElement).findByRole('group', {
      name: 'Approve the Spec',
    });
    expect(within(group).getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Request changes' })).toBeInTheDocument();
  });

  it('shows the version and the comparison link of a Spec before approving it', async () => {
    const { region } = await open();
    const item = within(region)
      .getAllByRole('listitem')
      .find((li) => li.getAttribute('data-ask')?.includes('Spec of payments'));
    const group = await within(item as HTMLElement).findByRole('group', {
      name: 'Approve the Spec',
    });
    expect(group).toHaveTextContent('Version 2 of the Spec awaits approval.');
    expect(group).toHaveTextContent('It changed since the last approval, of version 1.');
    expect(
      within(group).getByRole('link', { name: 'Compare the versions in the store' }),
    ).toHaveAttribute(
      'href',
      'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=2001&selectedPageVersions=2&selectedPageVersions=1',
    );
  });

  it('shows the Tickets against the User stories, the uncovered one marked, before approving a breakdown', async () => {
    const { region } = await open();
    const item = within(region)
      .getAllByRole('listitem')
      .find((li) => li.getAttribute('data-ask') === 'Approve the breakdown of basket.');
    const group = await within(item as HTMLElement).findByRole('group', {
      name: 'Approve the breakdown',
    });
    expect(within(group).getByRole('listitem', { name: 'basket/S1' })).toHaveTextContent(
      'basket.T1 ready-for-agent',
    );
    expect(within(group).getByRole('note', { name: 'Uncovered User stories' })).toHaveTextContent(
      '1 User story has no Ticket: basket/S2.',
    );
  });

  it('offers a link to the place where an item without an approval can be done', async () => {
    const { region } = await open();
    const item = within(region)
      .getAllByRole('listitem')
      .find((li) => li.getAttribute('data-ask') === 'Finish the Spec of shipping.');
    expect(
      within(item as HTMLElement).getByRole('link', { name: 'Open the Feature record' }),
    ).toHaveAttribute('href', 'https://example.atlassian.net/browse/SHOP-5');
  });

  it('names the Feature of an item as a link to its Feature page', async () => {
    const { region } = await open();
    const mine = within(region).getByRole('list', { name: 'Waiting for you' });
    expect(within(mine).getAllByRole('link', { name: 'payments' })[0]).toHaveAttribute(
      'href',
      '#/feature/payments',
    );
  });

  it('groups everything that waits by who acts next, the person included', async () => {
    const { region } = await open({ signedInAs: [] });
    expect(within(region).getByText('Nothing waits for you.')).toBeInTheDocument();
    const group = within(region).getByRole('list', { name: 'Spec approvers' });
    expect(
      within(group)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('data-ask')),
    ).toEqual([
      'Approve version 2 of the Spec of payments, or request changes.',
      'Approve version 1 of the Spec of customers, or request changes.',
    ]);
    expect(within(region).getByRole('list', { name: 'Breakdown approvers' })).toBeInTheDocument();
    expect(within(region).getByRole('list', { name: 'Owners' })).toBeInTheDocument();
  });

  it('offers no approval to somebody else in the groups, only the link', async () => {
    const { region } = await open({ signedInAs: [] });
    expect(within(region).queryByRole('group', { name: 'Approve the Spec' })).toBeNull();
    expect(within(region).getAllByRole('link', { name: 'Open the Spec' }).length).toBe(2);
  });

  it('shows how much waits on people and how much on agents', async () => {
    const { region } = await open();
    expect(within(region).getByText('4 Features wait on people.')).toBeInTheDocument();
    expect(within(region).getByText('0 Features wait on agents.')).toBeInTheDocument();
  });

  it('says that nothing waits when nothing does', async () => {
    const project = inventProject()
      .feature('vouchers', { title: 'Vouchers', dropped: true })
      .build();
    const answer = {
      ...approvalAnswer(),
      snapshot: buildProjectSnapshot({ ...project, now: new Date('2026-12-01T10:00:00Z') }),
      sources: sourcesRead(),
    };
    const { region } = await open({ signedInAs: [ANA] }, answer);
    await waitFor(() => expect(within(region).getByText('Nothing waits.')).toBeInTheDocument());
    expect(within(region).getByText('0 Features wait on people.')).toBeInTheDocument();
  });
});
