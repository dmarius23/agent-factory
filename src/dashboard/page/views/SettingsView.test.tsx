import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { fakeApi, sessionAnswer, settingsAnswer } from '../fixed-snapshots.js';

beforeEach(() => {
  window.location.hash = '#/settings';
});

const signedIn = sessionAnswer({
  signedInAs: [
    { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' },
    { system: 'GitHub', state: 'signed-in', identity: 'ana-pop' },
  ],
});

async function settings(answer = settingsAnswer(), session = signedIn) {
  const { api, calls } = fakeApi([answer]);
  render(<App api={{ ...api, session: () => Promise.resolve(session) }} />);
  return { page: await screen.findByRole('region', { name: 'Settings' }), calls };
}

const rowsOf = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('the Settings view: a valid configuration', () => {
  it('is one link of the navigation', async () => {
    await settings();

    const views = screen.getByRole('navigation', { name: 'Views' });
    expect(within(views).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '#/settings',
    );
  });

  it.each([
    [
      'docs/agents/issue-tracker.md',
      [
        'Tracker: Jira, site example.atlassian.net, project SHOP',
        'Spec store: Confluence, site example.atlassian.net, space SHOP, parent page 1001, requirements page 1002, inventory page Legacy system',
        'Code: github, repository acme/shop, default branch main',
      ],
    ],
    [
      'docs/agents/triage-labels.md',
      [
        'needs-triage: Needs triage',
        'needs-info: Needs info',
        'ready-for-agent: Ready for agent',
        'ready-for-human: Ready for human',
        'wontfix: Wontfix',
        'in build: In progress',
        'in review: In review',
        'done: Done',
      ],
    ],
    [
      'docs/agents/agent-factory.md',
      [
        'Spec approvers: Ana Pop (Tracker ana-account, git host ana-pop)',
        'Breakdown approvers: Ana Pop (Tracker ana-account, git host ana-pop)',
        'May move a Ticket: Ion Rus (git host ion-rus)',
        'Refresh interval: 45 seconds',
        'Pinned version: 1.4.0',
      ],
    ],
    [
      'docs/agents/drift.md',
      [
        'Judged after commit: 4f2a9c1',
        'Exempt commit types: chore, ci',
        'Ignored paths: docs/**, *.lock',
        'Accepted commits file: docs/agents/accepted-commits.md',
      ],
    ],
  ])('shows what %s says', async (file, rows) => {
    const { page } = await settings();

    const section = within(page).getByRole('region', { name: file });
    expect(rowsOf(within(section).getByRole('list'))).toEqual(rows);
  });

  it('says the place of the inventory in the Spec store line and that there is none to find', async () => {
    const { page } = await settings(settingsAnswer({ specStore: 'no-inventory' }));

    const section = within(page).getByRole('region', { name: 'docs/agents/issue-tracker.md' });
    expect(section).toHaveTextContent('no inventory: coverage is off');
  });

  it('says that the drift file is missing and drift is not set up, when the project has none', async () => {
    const { page } = await settings(settingsAnswer({ drift: 'off' }));

    const section = within(page).getByRole('region', { name: 'docs/agents/drift.md' });
    expect(section).toHaveTextContent('Drift is not set up: the project has no such file.');
  });

  it('shows no problem', async () => {
    const { page } = await settings();

    expect(within(page).getByText('No problem in the Project configuration.')).toBeInTheDocument();
  });

  it('shows the version of the tool and who the person is signed in as in each system', async () => {
    const { page } = await settings();

    expect(within(page).getByText('agent-factory 1.2.3')).toBeInTheDocument();
    expect(rowsOf(await within(page).findByRole('list', { name: 'Signed in as' }))).toEqual([
      'Atlassian: signed in as ana@example.com',
      'GitHub: signed in as ana-pop',
    ]);
  });
});

describe('the Settings view: a configuration with a problem', () => {
  it('lists each problem with what is wrong, in which file and at which key', async () => {
    const { page } = await settings(settingsAnswer({ problems: true }));

    const list = within(page).getByRole('list', { name: 'Problems' });
    expect(rowsOf(list)).toEqual([
      'Warning in docs/agents/agent-factory.md, key refresh-interval-seconds: Set refresh-interval-seconds to a whole number between 5 and 86400.',
      'Warning in docs/agents/drift.md: Name the commit after which commits are judged.',
    ]);
    expect(
      within(page).queryByText('No problem in the Project configuration.'),
    ).not.toBeInTheDocument();
  });

  it('shows what could not be read as Unknown', async () => {
    const { page } = await settings(settingsAnswer({ problems: true }));

    const section = within(page).getByRole('region', { name: 'docs/agents/agent-factory.md' });
    expect(section).toHaveTextContent('Refresh interval: Unknown');
  });
});

describe('the Settings view: a missing sign-in', () => {
  it('says which system has no sign-in and how to fix it', async () => {
    const { page } = await settings(
      settingsAnswer(),
      sessionAnswer({
        signedInAs: [
          { system: 'Atlassian', state: 'not-signed-in', fix: 'Set ATLASSIAN_API_TOKEN.' },
          { system: 'GitHub', state: 'unknown' },
        ],
      }),
    );

    expect(rowsOf(await within(page).findByRole('list', { name: 'Signed in as' }))).toEqual([
      'Atlassian: not signed in. Set ATLASSIAN_API_TOKEN.',
      'GitHub: Unknown',
    ]);
  });
});

describe('the Settings view is read-only', () => {
  it('offers no field, no button and no form to change a setting', async () => {
    const { page, calls } = await settings(settingsAnswer({ problems: true }));
    await within(page).findByRole('list', { name: 'Signed in as' });

    expect(within(page).queryAllByRole('textbox')).toEqual([]);
    expect(within(page).queryAllByRole('combobox')).toEqual([]);
    expect(within(page).queryAllByRole('button')).toEqual([]);
    expect(page.querySelector('form, input, select, textarea')).toBeNull();
    expect(page).toHaveTextContent('Change a setting in the file named above');
    expect(calls.filter((call) => /approve|save/i.test(call))).toEqual([]);
  });
});
