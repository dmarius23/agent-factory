import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { fakeApi, sessionAnswer, shopAnswer } from './fixed-snapshots.js';
import type { PageApi } from './client.js';

beforeEach(() => {
  window.location.hash = '';
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

/** A local program whose first load is not done until the test says so. */
function loading() {
  const { api } = fakeApi([shopAnswer()]);
  let progress = sessionAnswer({ load: { state: 'reading', stores: [] } });
  let done: () => void = () => undefined;
  const first = new Promise<Awaited<ReturnType<PageApi['snapshot']>>>((resolve) => {
    done = () => resolve(shopAnswer());
  });
  const slow: PageApi = {
    ...api,
    snapshot: () => first,
    session: () => Promise.resolve(progress),
  };
  return {
    api: slow,
    progress: (load: typeof progress.load) => void (progress = sessionAnswer({ load })),
    finish: done,
  };
}

describe('the first load', () => {
  it('says that the project is being read, before anything is known of the progress', async () => {
    render(<App api={loading().api} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

    expect(screen.getByText('Reading the project...')).toBeInTheDocument();
  });

  it('shows how many records each store has read, and goes on asking while it waits', async () => {
    const { api, progress } = loading();
    render(<App api={api} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

    progress({
      state: 'reading',
      stores: [
        { store: 'tracker', loaded: 500 },
        { store: 'spec-store', loaded: 40, finished: true },
      ],
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));

    const lines = screen.getByRole('list', { name: 'Progress of the first load' });
    expect(lines).toHaveTextContent('Tracker: 500 read');
    expect(lines).toHaveTextContent('Spec store: 40 read, done');
  });

  it('takes the progress away when the project is read', async () => {
    const { api, progress, finish } = loading();
    render(<App api={api} />);
    progress({ state: 'reading', stores: [{ store: 'tracker', loaded: 500 }] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(screen.getByRole('list', { name: 'Progress of the first load' })).toBeInTheDocument();

    await act(async () => {
      finish();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.queryByRole('list', { name: 'Progress of the first load' })).toBeNull();
    expect(screen.queryByText('Reading the project...')).toBeNull();
  });
});
