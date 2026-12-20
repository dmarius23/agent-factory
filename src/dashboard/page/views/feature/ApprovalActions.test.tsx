import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApprovalAnswer } from '../../../operations/approval.js';
import { App } from '../../App.js';
import { approvalAnswer, fakeApi, sessionAnswer } from '../../fixed-snapshots.js';
import { comparisonLink } from './spec-comparison.js';

const ANA = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' } as const;
const MARA = { ...ANA, identity: 'mara@example.com' } as const;

async function open(
  name: string,
  options: {
    approvals?: (call: string) => ApprovalAnswer | undefined;
    session?: Parameters<typeof sessionAnswer>[0];
    answers?: ReturnType<typeof approvalAnswer>[];
  } = {},
) {
  window.location.hash = `#/feature/${name}`;
  const fake = fakeApi(
    options.answers ?? [approvalAnswer()],
    {},
    options.approvals,
    sessionAnswer({ signedInAs: [ANA], ...options.session }),
  );
  render(<App api={fake.api} />);
  const page = await screen.findByRole('region', { name: `Feature ${name}` });
  return { page, calls: fake.calls };
}

const actions = (page: HTMLElement) =>
  within(page).findByRole('group', { name: 'Approve the Spec' });

beforeEach(() => {
  window.location.hash = '';
});

describe('the Feature page: approving a Spec', () => {
  it('offers Approve and Request changes for a Spec that awaits approval', async () => {
    const { page } = await open('payments');
    const group = await actions(page);
    expect(within(group).getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Request changes' })).toBeInTheDocument();
  });

  it.each(['shipping', 'basket'])(
    'offers nothing for %s, whose Spec does not await approval',
    async (name) => {
      const { page } = await open(name);
      expect(within(page).queryByRole('group', { name: 'Approve the Spec' })).toBeNull();
    },
  );

  it('names the version, says that it changed since the last approval and links to the comparison', async () => {
    const { page } = await open('payments');
    const group = await actions(page);
    expect(group).toHaveTextContent('Version 2 of the Spec awaits approval.');
    expect(group).toHaveTextContent('It changed since the last approval, of version 1.');
    expect(
      within(group).getByRole('link', { name: 'Compare the versions in the store' }),
    ).toHaveAttribute('href', expect.stringContaining('selectedPageVersions=1'));
  });

  it('says that a Spec that was never approved has nothing to compare', async () => {
    const { page } = await open('customers');
    const group = await actions(page);
    expect(group).toHaveTextContent('It was never approved: there is nothing to compare.');
    expect(
      within(group).queryByRole('link', { name: 'Compare the versions in the store' }),
    ).toBeNull();
  });

  it('asks for confirmation that says where it is recorded and under which name, and sends nothing before', async () => {
    const { page, calls } = await open('payments');
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));

    const confirm = await screen.findByRole('group', { name: 'Confirm the approval' });
    expect(confirm).toHaveTextContent('Approve version 2 of the Spec of payments?');
    expect(confirm).toHaveTextContent('Jira at example.atlassian.net, on the Epic SHOP-');
    expect(confirm).toHaveTextContent('under the name ana@example.com');
    expect(calls.filter((call) => call.startsWith('approve'))).toEqual([]);
  });

  it('sends the approval after the confirmation, shows it recorded and refreshes at once', async () => {
    const after = approvalAnswer();
    const { page, calls } = await open('payments', { answers: [approvalAnswer(), after] });
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm the approval' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Recorded in Jira at example.atlassian.net, on the Epic SHOP-1, under the name ana@example.com.',
    );
    expect(calls).toContain('approve spec payments');
    await waitFor(() => expect(calls).toContain('refresh'));
  });

  it('cancelling the confirmation sends nothing', async () => {
    const { page, calls } = await open('payments');
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Confirm the approval' })).toBeNull();
    expect(calls.filter((call) => call.startsWith('approve'))).toEqual([]);
  });

  it('shows the reason of the store when it refuses, and does not refresh as if it worked', async () => {
    const { page, calls } = await open('payments', {
      approvals: () => ({
        ok: false,
        status: 409,
        reason: 'Jira refused: The Epic has an open Question.',
      }),
    });
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm the approval' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Jira refused: The Epic has an open Question.',
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(calls).not.toContain('refresh');
  });

  it('shows the failure when the local program cannot be reached', async () => {
    window.location.hash = '#/feature/payments';
    const fake = fakeApi([approvalAnswer()], {}, undefined, sessionAnswer({ signedInAs: [ANA] }));
    fake.api.approve = () => Promise.reject(new Error('The local program answered 500.'));
    render(<App api={fake.api} />);
    const page = await screen.findByRole('region', { name: 'Feature payments' });
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm the approval' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The local program answered 500.');
  });
});

describe('the Feature page: requesting changes', () => {
  const ask = async (comment: string) => {
    const { page, calls } = await open('payments');
    fireEvent.click(within(await actions(page)).getByRole('button', { name: 'Request changes' }));
    const box = await screen.findByRole('textbox', { name: 'Comment' });
    if (comment !== '') fireEvent.change(box, { target: { value: comment } });
    return { calls };
  };

  it.each(['', '   '])(
    'needs a comment (%j): the request cannot be reviewed without one',
    async (comment) => {
      await ask(comment);
      if (comment !== '')
        fireEvent.change(screen.getByRole('textbox', { name: 'Comment' }), {
          target: { value: comment },
        });
      expect(screen.getByRole('button', { name: 'Review the request' })).toBeDisabled();
      expect(screen.getByText('A request for changes needs a comment.')).toBeInTheDocument();
    },
  );

  it('asks for confirmation naming the place and the name, then sends the comment', async () => {
    const { calls } = await ask('Define refunds.');
    fireEvent.click(screen.getByRole('button', { name: 'Review the request' }));

    const confirm = await screen.findByRole('group', { name: 'Confirm the request for changes' });
    expect(confirm).toHaveTextContent('Send this request for changes on the Spec of payments?');
    expect(confirm).toHaveTextContent('under the name ana@example.com');
    expect(calls.filter((call) => call.startsWith('request-changes'))).toEqual([]);

    fireEvent.click(
      within(confirm).getByRole('button', { name: 'Confirm the request for changes' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Recorded in Jira');
    expect(calls).toContain('request-changes payments Define refunds.');
    await waitFor(() => expect(calls).toContain('refresh'));
  });
});

describe('the Feature page: a person who may not approve', () => {
  it('is not offered the action and sees why', async () => {
    const { page } = await open('payments', { session: { signedInAs: [MARA] } });
    const note = await within(page).findByRole('note', { name: 'Approving the Spec' });
    expect(note).toHaveTextContent(
      'mara@example.com is not among the Spec approvers of the Project configuration',
    );
    expect(within(page).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Request changes' })).toBeNull();
  });

  it('is told to sign in when the sign-in is missing', async () => {
    const { page } = await open('payments', {
      session: {
        signedInAs: [
          { system: 'Atlassian', state: 'not-signed-in', fix: 'Set ATLASSIAN_API_TOKEN.' },
        ],
      },
    });
    const note = await within(page).findByRole('note', { name: 'Approving the Spec' });
    expect(note).toHaveTextContent('You are not signed in to Atlassian');
    expect(note).toHaveTextContent('Set ATLASSIAN_API_TOKEN.');
  });
});

describe('comparisonLink', () => {
  it.each([
    [
      'https://example.atlassian.net/wiki/spaces/SHOP/pages/2001/Payments',
      '1',
      '2',
      'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=2001&selectedPageVersions=2&selectedPageVersions=1',
    ],
    [
      'https://github.com/acme/shop/blob/main/specs/payments.md',
      'a1',
      'b2',
      'https://github.com/acme/shop/commits/main/specs/payments.md',
    ],
    ['https://wiki.example.com/payments', '1', '2', 'https://wiki.example.com/payments'],
  ])('%s from %s to %s', (link, approved, current, expected) => {
    expect(comparisonLink(link, approved, current)).toBe(expected);
  });
});
