import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApprovalAnswer } from '../../../operations/approval.js';
import { App } from '../../App.js';
import { approvalAnswer, fakeApi, sessionAnswer } from '../../fixed-snapshots.js';

const ANA = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' } as const;
const MARA = { ...ANA, identity: 'mara@example.com' } as const;

async function open(
  name: string,
  options: {
    approvals?: (call: string) => ApprovalAnswer | undefined;
    session?: Parameters<typeof sessionAnswer>[0];
  } = {},
) {
  window.location.hash = `#/feature/${name}`;
  const fake = fakeApi(
    [approvalAnswer(), approvalAnswer()],
    {},
    options.approvals,
    sessionAnswer({ signedInAs: [ANA], ...options.session }),
  );
  render(<App api={fake.api} />);
  const page = await screen.findByRole('region', { name: `Feature ${name}` });
  return { page, calls: fake.calls };
}

const actions = (page: HTMLElement) =>
  within(page).findByRole('group', { name: 'Approve the breakdown' });

beforeEach(() => {
  window.location.hash = '';
});

describe('the Feature page: approving a Ticket breakdown', () => {
  it('offers Approve for a breakdown that awaits approval', async () => {
    const { page } = await open('basket');
    expect(within(await actions(page)).getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it.each(['payments', 'shipping'])(
    'offers nothing for %s, whose breakdown does not await approval',
    async (name) => {
      const { page } = await open(name);
      expect(within(page).queryByRole('group', { name: 'Approve the breakdown' })).toBeNull();
    },
  );

  it('shows the Tickets against the User stories before approving', async () => {
    const { page } = await open('basket');
    const covered = within(await actions(page)).getByRole('listitem', { name: 'basket/S1' });
    expect(covered).toHaveTextContent('As a customer, I want to add an item');
    expect(covered).toHaveTextContent('basket.T1 ready-for-agent');
  });

  it('marks the User story that no Ticket covers, and says how many there are', async () => {
    const { page } = await open('basket');
    const group = await actions(page);
    const uncovered = within(group).getByRole('listitem', { name: 'basket/S2' });
    expect(uncovered).toHaveTextContent('No Ticket covers this User story');
    expect(within(group).getByRole('note', { name: 'Uncovered User stories' })).toHaveTextContent(
      '1 User story has no Ticket: basket/S2.',
    );
    expect(
      within(within(group).getByRole('listitem', { name: 'basket/S1' })).queryByText(
        'No Ticket covers this User story',
      ),
    ).toBeNull();
  });

  it('asks for confirmation naming the place and the name, and sends nothing before', async () => {
    const { page, calls } = await open('basket');
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    const confirm = await screen.findByRole('group', { name: 'Confirm the approval' });
    expect(confirm).toHaveTextContent('Approve the breakdown of basket?');
    expect(confirm).toHaveTextContent('Jira at example.atlassian.net, on the Epic SHOP-');
    expect(confirm).toHaveTextContent('under the name ana@example.com');
    expect(calls.filter((call) => call.startsWith('approve'))).toEqual([]);
  });

  it('sends the approval of the breakdown, shows it recorded and refreshes at once', async () => {
    const { page, calls } = await open('basket');
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm the approval' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Recorded in Jira');
    expect(calls).toContain('approve breakdown basket');
    await waitFor(() => expect(calls).toContain('refresh'));
  });

  it('shows the reason of the store when it refuses, and does not refresh', async () => {
    const { page, calls } = await open('basket', {
      approvals: () => ({ ok: false, status: 409, reason: 'Jira refused: no such transition.' }),
    });
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm the approval' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Jira refused: no such transition.');
    expect(screen.queryByRole('status')).toBeNull();
    expect(calls).not.toContain('refresh');
  });

  it('does not offer the action to a person who is not a breakdown approver, and says why', async () => {
    const { page } = await open('basket', { session: { signedInAs: [MARA] } });
    const note = await within(page).findByRole('note', { name: 'Approving the breakdown' });
    expect(note).toHaveTextContent('mara@example.com is not among the breakdown approvers');
    expect(within(page).queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});
