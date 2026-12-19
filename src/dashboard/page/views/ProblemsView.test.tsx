import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { addressOf } from '../address.js';
import { cleanAnswer, fakeApi, problemsAnswer } from '../fixed-snapshots.js';
import { ROUTES } from '../routes.js';
import { ProblemsView } from './ProblemsView.js';

beforeEach(() => {
  window.location.hash = '';
});

function show(answer = problemsAnswer(), query: Record<string, string> = {}) {
  return render(
    <ProblemsView
      answer={answer}
      api={fakeApi([answer]).api}
      params={{}}
      query={query}
      addressOf={(id, params, q) => addressOf(id, params, q, ROUTES)}
    />,
  );
}

const entries = () =>
  within(screen.getByRole('list', { name: 'Problems' }))
    .getAllByRole('listitem')
    .map((item) => item.getAttribute('data-kind') + ' ' + item.getAttribute('data-severity'));

describe('the Problems view: what it lists', () => {
  it('lists the problems, the drift findings, the coverage gaps, the unassigned entry points and the unowned code, errors first', () => {
    show();

    expect(entries()).toEqual([
      'problem error',
      'problem error',
      'drift warning',
      'unowned-code warning',
      'coverage-gap warning',
      'unassigned-entry-point warning',
    ]);
  });

  it('shows the severity, the artifact, the reason, how to fix it and a link of a problem of core', () => {
    show(problemsAnswer(), { kind: 'problem', feature: 'payments' });

    const item = within(screen.getByRole('list', { name: 'Problems' })).getByRole('listitem');
    expect(within(item).getByText('Error')).toBeInTheDocument();
    expect(within(item).getByText('payments')).toBeInTheDocument();
    expect(
      within(item).getByText('A Feature depends on a Feature that is not in the project.'),
    ).toBeInTheDocument();
    expect(within(item).queryByText('dependency-on-unknown-feature')).toBeNull();
    expect(
      within(item).getByText(/Correct the short name in the "Depends on:" line/),
    ).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      'https://example.atlassian.net/browse/SHOP-1',
    );
  });

  it('shows a drift finding with its commit, the reason and the line that clears it', () => {
    show(problemsAnswer(), { kind: 'drift' });

    const item = within(screen.getByRole('list', { name: 'Problems' })).getByRole('listitem');
    expect(within(item).getByText('Warning')).toBeInTheDocument();
    expect(within(item).getByText('abcdef1')).toBeInTheDocument();
    expect(
      within(item).getByText(
        'Commit abcdef1 "Fix" touched the Area of payments without citing a Ticket of it.',
      ),
    ).toBeInTheDocument();
    expect(within(item).getByText(/Add one line to the accepted-commits file/)).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/commit/abcdef1234567',
    );
  });

  it.each([
    [
      'unowned-code',
      'project',
      '1 file on the default branch lies in no Area: src/misc/x.ts.',
      'Add the files to the Area of the Feature that owns them',
      'https://github.com/acme/shop',
    ],
    [
      'coverage-gap',
      'legacy:GET /gap',
      'The entry point GET /gap (route, src/Legacy.cs) has no User story in an approved Spec.',
      'Write a User story in the Spec of payments that traces to "legacy:GET /gap"',
      undefined,
    ],
    [
      'unassigned-entry-point',
      'legacy:GET /orphans',
      'The entry point GET /orphans (route, src/Legacy.cs) is assigned to no Feature.',
      'Put the short name of its Feature in the Feature column of the inventory, or retire it with a reason.',
      undefined,
    ],
  ])('shows the %s with artifact, reason, fix and link', (kind, artifact, reason, fix, link) => {
    show(problemsAnswer(), { kind });

    const item = within(screen.getByRole('list', { name: 'Problems' })).getByRole('listitem');
    expect(within(item).getByText(artifact)).toBeInTheDocument();
    expect(within(item).getByText(reason)).toBeInTheDocument();
    expect(
      within(item).getByText(new RegExp(fix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
    ).toBeInTheDocument();
    if (link === undefined) expect(within(item).queryByRole('link')).toBeNull();
    else expect(within(item).getByRole('link', { name: 'Open' })).toHaveAttribute('href', link);
  });

  it('lists the problem of the unowned code once', () => {
    show();

    expect(entries().filter((entry) => entry.startsWith('unowned-code'))).toHaveLength(1);
    expect(screen.queryByText('unowned-code')).toBeNull();
  });
});

describe('the Problems view: the filters', () => {
  it('keeps the entries of one Feature, by the artifact they are about', () => {
    show(problemsAnswer(), { feature: 'payments' });

    expect(entries()).toEqual(['problem error', 'drift warning', 'coverage-gap warning']);
  });

  it('keeps the entries of one kind', () => {
    show(problemsAnswer(), { kind: 'problem' });

    expect(entries()).toEqual(['problem error', 'problem error']);
  });

  it('combines the two filters', () => {
    show(problemsAnswer(), { kind: 'drift', feature: 'customers' });

    expect(screen.queryByRole('list', { name: 'Problems' })).toBeNull();
    expect(screen.getByText('No problem matches these filters.')).toBeInTheDocument();
  });

  it('offers every Feature and every kind in the filters', () => {
    show();

    expect(
      within(screen.getByLabelText('Feature'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All Features', 'payments', 'customers']);
    expect(
      within(screen.getByLabelText('Kind'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'All kinds',
      'Problem',
      'Drift finding',
      'Unowned code',
      'Coverage gap',
      'Unassigned entry point',
    ]);
  });

  it('changes the address of the page when a filter is chosen', async () => {
    render(<App api={fakeApi([problemsAnswer()]).api} />);
    window.location.hash = '#/problems';
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    fireEvent.change(await screen.findByLabelText('Kind'), { target: { value: 'drift' } });

    expect(window.location.hash).toBe('#/problems?kind=drift');
  });
});

describe('the Problems view: no problems', () => {
  it('shows an empty list that says so', () => {
    show(cleanAnswer());

    expect(screen.getByText('No problem and no finding in the project.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Problems' })).toBeNull();
  });
});

describe('the Problems view: in the page', () => {
  it('is in the navigation as Problems', async () => {
    render(<App api={fakeApi([problemsAnswer()]).api} />);

    expect(await screen.findByRole('link', { name: 'Problems' })).toHaveAttribute(
      'href',
      '#/problems',
    );
  });
});
