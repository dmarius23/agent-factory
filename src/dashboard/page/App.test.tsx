import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import { App } from './App.js';
import type { Route } from './address.js';
import {
  driftAnswer,
  driftNotSetUpAnswer,
  failedSourceAnswer,
  fakeApi,
  limitedAnswer,
  notSetUpAnswer,
  sampleAnswer,
  shopAnswer,
} from './fixed-snapshots.js';
import { ROUTES } from './routes.js';

beforeEach(() => {
  window.location.hash = '';
  setHidden(false);
});
afterEach(() => vi.useRealTimers());

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('the page', () => {
  it('shows every Feature on the board, in the column of its Feature status', async () => {
    render(<App api={fakeApi().api} />);

    const board = await screen.findByRole('region', { name: 'Pipeline board' });
    expect(
      within(board)
        .getAllByRole('region', { name: /^Column / })
        .filter((column) => within(column).queryAllByRole('article').length > 0)
        .map((column) => column.getAttribute('aria-label')),
    ).toEqual([
      'Column Needs info',
      'Column Spec awaiting approval',
      'Column Breakdown awaiting approval',
    ]);
  });

  it('shows the version of the tool', async () => {
    render(<App api={fakeApi([shopAnswer('1.2.3')]).api} />);

    expect(await screen.findByText('agent-factory 1.2.3')).toBeInTheDocument();
  });

  it('says that it is loading until the snapshot comes', () => {
    const { api } = fakeApi();
    render(<App api={{ ...api, snapshot: () => new Promise(() => undefined) }} />);

    expect(screen.getByText('Reading the project...')).toBeInTheDocument();
  });

  it('says that the local program cannot be reached when the first request fails', async () => {
    const { api } = fakeApi();
    render(
      <App
        api={{
          ...api,
          snapshot: () => Promise.reject(new Error('The secret is missing or wrong.')),
        }}
      />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The dashboard could not read the project: The secret is missing or wrong.',
    );
  });

  it('shows what the local program says is wrong, line by line, in place of the Features', async () => {
    const { notSetUp: _skill, ...notSetUp } = notSetUpAnswer();
    const { api } = fakeApi([
      { ...notSetUp, lines: ['Fix the Project configuration.', 'Run it again.'] },
    ]);
    render(<App api={api} />);

    expect(await screen.findByText('Fix the Project configuration.')).toBeInTheDocument();
    expect(screen.getByText('Run it again.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Pipeline board' })).toBeNull();
  });

  it('shows the skill to run when the project has not been set up', async () => {
    render(<App api={fakeApi([notSetUpAnswer()]).api} />);

    expect(await screen.findByText(/This project has not been set up/)).toHaveTextContent(
      'Run the skill /setup-agent-factory.',
    );
    expect(screen.queryByRole('navigation', { name: 'Summary' })).toBeNull();
  });
});

describe('what could not be worked out', () => {
  it('is shown as Unknown, in the list and on the page of the Feature', async () => {
    const project = inventProject()
      .feature('customers', { title: 'Customer accounts', spec: 'approved' })
      .build();
    const snapshot = buildProjectSnapshot({
      ...project,
      sources: {
        ...project.sources,
        unreadable: [{ source: 'approvals', reason: 'Confluence could not be reached.' }],
      },
      now: new Date('2026-12-01T10:00:00Z'),
    });
    window.location.hash = '#/board';
    render(<App api={fakeApi([shopAnswer('1', { snapshot })]).api} />);

    const column = await screen.findByRole('region', { name: 'Column Unknown' });
    expect(within(column).getByRole('link', { name: 'customers' })).toBeInTheDocument();
  });
});

describe('the summary', () => {
  it('counts the Features, in build, in review, shipped, waiting on people and blocked', async () => {
    render(<App api={fakeApi([sampleAnswer()]).api} />);

    const summary = await screen.findByRole('navigation', { name: 'Summary' });
    expect(
      within(summary)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      '10 Features',
      '1 In build',
      '1 In review',
      '1 Shipped',
      '7 Waiting on people',
      '1 Blocked',
      '0 With drift',
    ]);
  });

  it.each([
    ['Blocked', ['returns']],
    ['In build', ['basket']],
    ['In review', ['checkout']],
    ['Shipped', ['reviews']],
    [
      'Waiting on people',
      ['customers', 'catalogue', 'payments', 'shipping', 'returns', 'loyalty', 'checkout'],
    ],
  ])('opens the Features behind the number %s', async (label, names) => {
    render(<App api={fakeApi([sampleAnswer()]).api} />);

    const link = await screen.findByRole('link', { name: new RegExp(`${label}$`) });
    await act(async () => link.click());
    await act(async () => undefined);

    const board = await screen.findByRole('region', { name: 'Pipeline board' });
    expect(
      within(board)
        .getAllByRole('article')
        .map((card) => within(card).getAllByRole('link')[0]?.textContent)
        .sort(),
    ).toEqual([...names].sort());
  });

  it('is on every view', async () => {
    window.location.hash = '#/feature/payments';
    render(<App api={fakeApi([sampleAnswer()]).api} />);

    expect(await screen.findByRole('navigation', { name: 'Summary' })).toBeInTheDocument();
  });
});

describe('the address of every view and Feature', () => {
  it('opens the page of a Feature from the address, with its Feature status', async () => {
    window.location.hash = '#/feature/payments';
    render(<App api={fakeApi().api} />);

    const page = await screen.findByRole('region', { name: 'Feature payments' });
    expect(page).toHaveTextContent('Invoices and payments');
    expect(page).toHaveTextContent('Feature status: Spec awaiting approval');
  });

  it('gives each Feature name on the board the address of its page', async () => {
    render(<App api={fakeApi().api} />);

    const links = await screen.findAllByRole('link', { name: 'payments' });
    expect(links[0]).toHaveAttribute('href', '#/feature/payments');
  });

  it('follows the address when it changes', async () => {
    render(<App api={fakeApi().api} />);
    await screen.findByRole('region', { name: 'Pipeline board' });

    act(() => {
      window.location.hash = '#/feature/shipping';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(await screen.findByRole('region', { name: 'Feature shipping' })).toBeInTheDocument();
  });

  it('says so when no Feature has the name in the address', async () => {
    window.location.hash = '#/feature/nothing';
    render(<App api={fakeApi().api} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The project has no Feature named nothing.',
    );
  });

  it('says so when no view has the address', async () => {
    window.location.hash = '#/nowhere';
    render(<App api={fakeApi().api} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('No view has this address.');
  });

  it('lists in the navigation the routes that are for it, and a route added to the table is one more link', async () => {
    const Extra: Route['view'] = () => <p>The extra view</p>;
    const routes: Route[] = [
      ...ROUTES,
      { id: 'extra', label: 'Extra', pattern: '/extra', inNavigation: true, view: Extra },
    ];
    window.location.hash = '#/extra';
    render(<App api={fakeApi().api} routes={routes} />);

    const views = await screen.findByRole('navigation', { name: 'Views' });
    expect(
      within(views)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      ...ROUTES.filter((route) => route.inNavigation).map((route) => route.label),
      'Extra',
    ]);
    expect(screen.getByText('The extra view')).toBeInTheDocument();
  });
});

describe('the refresh of the page', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: false }));

  const settle = () => act(async () => vi.advanceTimersByTimeAsync(0));
  const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

  it('asks for the snapshot on the interval of the answer, sending the mark it has', async () => {
    const { api, calls } = fakeApi([shopAnswer('1', { refreshIntervalSeconds: 30 })]);
    render(<App api={api} />);
    await settle();

    await advance(29_999);
    expect(calls.filter((call) => call.startsWith('snapshot'))).toEqual(['snapshot']);
    await advance(1);
    expect(calls.filter((call) => call.startsWith('snapshot'))).toEqual([
      'snapshot',
      'snapshot mark-1',
    ]);
  });

  it('does not draw the view again when the snapshot did not change', async () => {
    let drawn = 0;
    const Counting: Route['view'] = () => {
      drawn += 1;
      return <p>counting</p>;
    };
    window.location.hash = '#/counting';
    const routes: Route[] = [
      ...ROUTES,
      {
        id: 'counting',
        label: 'Counting',
        pattern: '/counting',
        inNavigation: true,
        view: Counting,
      },
    ];
    render(<App api={fakeApi().api} routes={routes} />);
    await settle();
    const first = drawn;

    await advance(60_000);

    expect(first).toBeGreaterThan(0);
    expect(drawn).toBe(first);
  });

  it('draws the view again when the snapshot changed', async () => {
    const { api } = fakeApi([shopAnswer(), sampleAnswer()]);
    render(<App api={api} />);
    await settle();
    expect(screen.getByRole('link', { name: '3 Features' })).toBeInTheDocument();

    await advance(20_000);

    expect(screen.getByRole('link', { name: '10 Features' })).toBeInTheDocument();
  });

  it('shows the new time of reading without drawing the views again', async () => {
    const first = shopAnswer();
    const { api } = fakeApi([first]);
    const later = '2026-12-01T10:00:20.000Z';
    api.snapshot = (since) =>
      Promise.resolve(
        since === undefined
          ? first
          : {
              unchanged: true as const,
              mark: first.mark,
              readAt: later,
              sources: first.sources.map((source) => ({ ...source, lastRead: later })),
            },
      );
    render(<App api={api} />);
    await settle();
    expect(screen.getByText('Tracker: last read 10:00:00 UTC')).toBeInTheDocument();

    await advance(20_000);

    expect(screen.getByText('Tracker: last read 10:00:20 UTC')).toBeInTheDocument();
  });

  it('reads the sources again at once with the Refresh now button', async () => {
    const { api, calls } = fakeApi();
    render(<App api={api} />);
    await settle();

    await act(async () => screen.getByRole('button', { name: 'Refresh now' }).click());

    expect(calls).toContain('refresh');
  });

  it('stops asking while the tab is hidden, tells the local program, and asks at once when it is shown', async () => {
    const { api, calls } = fakeApi();
    render(<App api={api} />);
    await settle();

    act(() => setHidden(true));
    await advance(120_000);
    expect(calls.filter((call) => call.startsWith('snapshot'))).toHaveLength(1);
    expect(calls).toContain('visibility false');

    act(() => setHidden(false));
    await settle();
    expect(calls.filter((call) => call.startsWith('snapshot'))).toHaveLength(2);
    expect(calls).toContain('visibility true');
  });

  it('keeps what it shows and says so when the local program cannot be reached on a later asking', async () => {
    const { api } = fakeApi();
    render(<App api={api} />);
    await settle();
    api.snapshot = () => Promise.reject(new Error('Failed to fetch'));

    await advance(20_000);

    expect(screen.getByRole('region', { name: 'Pipeline board' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('could not reach the local program');
  });
});

describe('freshness and warnings', () => {
  it('shows when each source was last read, on every view', async () => {
    window.location.hash = '#/feature/payments';
    render(<App api={fakeApi().api} />);

    const sources = await screen.findByRole('list', { name: 'Sources' });
    expect(
      within(sources)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Tracker: last read 10:00:00 UTC',
      'Spec store: last read 10:00:00 UTC',
      'Approvals: last read 10:00:00 UTC',
      'Code: last read 10:00:00 UTC',
    ]);
  });

  it('shows Unknown for a source that was never read, warns at the top, and shows the rest', async () => {
    render(<App api={fakeApi([failedSourceAnswer()]).api} />);

    expect(await screen.findByText('Tracker: last read Unknown')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Pipeline board' })).toBeInTheDocument();
  });

  it('warns about a sign-in that is missing, with the system and how to fix it', async () => {
    render(<App api={fakeApi([failedSourceAnswer()]).api} />);

    const warning = await screen.findByRole('alert');
    expect(warning).toHaveTextContent('Sign-in missing or expired for Jira (Tracker)');
    expect(warning).toHaveTextContent('Set it to a personal API token, outside the repository.');
  });

  it('warns about a source that its system limits, with how old its facts are and when it answers again', async () => {
    render(<App api={fakeApi([limitedAnswer()]).api} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'GitHub limits requests, so the Code shows data that is 10 minutes old. It answers again from 10:05:00 UTC.',
    );
    expect(screen.getByText('Code: last read 09:50:00 UTC')).toBeInTheDocument();
  });

  it('gives no warning when every source was read', async () => {
    render(<App api={fakeApi().api} />);
    await screen.findByRole('region', { name: 'Pipeline board' });

    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the session', () => {
  it('shows who the person is signed in as in each system, and says how to fix a sign-in that is missing', async () => {
    render(<App api={fakeApi().api} />);

    const session = await screen.findByText('Session');
    await act(async () => session.click());

    const list = await screen.findByRole('list', { name: 'Signed in as' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Atlassian: signed in as ana@example.com',
      'GitHub: not signed in. Run "gh auth login" again.',
    ]);
  });

  it('says Unknown when the session cannot be read', async () => {
    const { api } = fakeApi();
    render(<App api={{ ...api, session: () => Promise.reject(new Error('x')) }} />);

    const session = await screen.findByText('Session');
    await act(async () => session.click());

    expect(await screen.findByText('Unknown')).toBeInTheDocument();
  });
});

describe('the summary: drift', () => {
  it('counts the Features with drift and opens the board filtered to them', async () => {
    window.location.hash = '#/board';
    render(<App api={fakeApi([driftAnswer()]).api} />);

    const link = await screen.findByRole('link', { name: '1 With drift' });
    await act(async () => link.click());
    await act(async () => undefined);

    const board = await screen.findByRole('region', { name: 'Pipeline board' });
    expect(
      within(board)
        .getAllByRole('article')
        .map((card) => within(card).getAllByRole('link')[0]?.textContent),
    ).toEqual(['basket']);
  });

  it('says that drift is not set up, with no number, when the project has no drift file', async () => {
    window.location.hash = '#/board';
    render(<App api={fakeApi([driftNotSetUpAnswer()]).api} />);

    const summary = await screen.findByRole('navigation', { name: 'Summary' });
    expect(within(summary).queryByRole('link', { name: /With drift/ })).toBeNull();
    expect(summary).toHaveTextContent('Drift: not set up');
    const board = await screen.findByRole('region', { name: 'Pipeline board' });
    expect(within(board).queryByText('Drift')).toBeNull();
  });
});
