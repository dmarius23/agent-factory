import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import { shopAnswer } from './fixed-snapshots.js';

describe('the page', () => {
  it('shows every Feature with its Feature status, from the snapshot', async () => {
    render(<App snapshot={() => Promise.resolve(shopAnswer())} />);

    const list = await screen.findByRole('list', { name: 'Features' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'customersBreakdown awaiting approval',
      'paymentsSpec awaiting approval',
      'shippingNeeds info',
    ]);
  });

  it('shows the version of the tool', async () => {
    render(<App snapshot={() => Promise.resolve(shopAnswer('1.2.3'))} />);

    expect(await screen.findByText('agent-factory 1.2.3')).toBeInTheDocument();
  });

  it('says that it is loading until the snapshot comes', () => {
    render(<App snapshot={() => new Promise(() => undefined)} />);

    expect(screen.getByText('Reading the project...')).toBeInTheDocument();
  });

  it('shows what the local program says is wrong, line by line, in place of the Features', async () => {
    render(
      <App
        snapshot={() =>
          Promise.resolve({
            ok: false,
            version: '1.2.3',
            lines: ['There is no Project configuration here.', 'Run /setup-agent-factory.'],
          })
        }
      />,
    );

    expect(await screen.findByText('There is no Project configuration here.')).toBeInTheDocument();
    expect(screen.getByText('Run /setup-agent-factory.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Features' })).toBeNull();
  });

  it('says that the local program cannot be reached when the request fails', async () => {
    render(<App snapshot={() => Promise.reject(new Error('The secret is missing or wrong.'))} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The dashboard could not read the project: The secret is missing or wrong.',
    );
  });
});
