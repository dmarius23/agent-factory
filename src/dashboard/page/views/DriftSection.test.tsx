import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { driftAnswer, driftNotSetUpAnswer, fakeApi } from '../fixed-snapshots.js';

beforeEach(() => {
  window.location.hash = '#/board';
});

async function open(feature: string, answer = driftAnswer()) {
  window.location.hash = `#/feature/${feature}`;
  render(<App api={fakeApi([answer]).api} />);
  const page = await screen.findByRole('region', { name: `Feature ${feature}` });
  return within(page).getByRole('region', { name: 'Drift' });
}

describe('the Feature page: drift findings', () => {
  it('shows a finding with its commit, author, date, files inside the Area, link and how to clear it', async () => {
    const drift = await open('basket');
    const findings = within(drift).getByRole('list', { name: 'Drift findings' });
    const finding = within(findings).getAllByRole('listitem')[0]!;
    expect(finding).toHaveTextContent('aaaaaaa Tweak the basket total');
    expect(finding).toHaveTextContent('Author: Ion Radu');
    expect(finding).toHaveTextContent('Date: 2026-12-10');
    expect(finding).toHaveTextContent('Files in the Area: src/basket/total.ts, src/basket/tax.ts');
    expect(finding).not.toHaveTextContent('README.md');
    expect(within(finding).getByRole('link', { name: 'Open the commit' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/commit/aaaaaaa1111',
    );
    expect(finding).toHaveTextContent('How to clear it: Add one line to the accepted-commits file');
    expect(finding).toHaveTextContent('aaaaaaa1111 basket.T<n>');
  });

  it('says there are no findings on a Feature without drift', async () => {
    const drift = await open('customers');
    expect(drift).toHaveTextContent('No drift findings.');
    expect(within(drift).queryByRole('list', { name: 'Drift findings' })).toBeNull();
  });
});

describe('the Feature page: accepted commits', () => {
  it('lists each accepted commit, in the order the code gives them, with its Ticket or its reason', async () => {
    const drift = await open('basket');
    const accepted = within(drift).getByRole('list', { name: 'Accepted commits' });
    const items = within(accepted).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('ccccccc Fix a label of the basket'),
      expect.stringContaining('bbbbbbb Round basket prices'),
    ]);
    expect(items[0]).toHaveTextContent('Reason: Typo in a label, no Ticket needed');
    expect(items[1]).toHaveTextContent('Ticket: basket.T1');
    expect(within(items[1]!).getByRole('link', { name: 'Open the commit' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/commit/bbbbbbb2222',
    );
  });

  it('says there are none on a Feature without accepted commits', async () => {
    const drift = await open('customers');
    expect(drift).toHaveTextContent('No accepted commits.');
  });
});

describe('the Feature page: drift not set up', () => {
  it('says so and shows no findings or accepted commits', async () => {
    const drift = await open('basket', driftNotSetUpAnswer());
    expect(drift).toHaveTextContent('Drift is not set up: the project has no drift file.');
    expect(within(drift).queryByRole('list')).toBeNull();
  });
});
