import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { fakeApi, mapAnswer, shopAnswer, ticketBoardAnswer } from './fixed-snapshots.js';
import { largeAnswer } from './large-snapshots.js';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
      constructor(public transform?: string) {}
    },
  );
});
beforeEach(() => {
  window.location.hash = '';
});

const STYLE = readFileSync('src/dashboard/page/style.css', 'utf8');
const ACTIONS = 'a[href], button, select, input, textarea, summary, [role="button"]';

describe('the keyboard', () => {
  it.each([
    ['#/board', shopAnswer()],
    ['#/tickets', ticketBoardAnswer()],
    ['#/map', mapAnswer()],
    ['#/feature/payments', shopAnswer()],
    ['#/problems', shopAnswer()],
    ['#/settings', shopAnswer()],
    ['#/trace', shopAnswer()],
    ['#/board', largeAnswer()],
  ])('reaches every action of %s with the Tab key', async (hash, answer) => {
    window.location.hash = hash;
    render(<App api={fakeApi([answer]).api} />);
    await screen.findByRole('region', { name: 'View' });

    const unreachable = [...document.querySelectorAll<HTMLElement>(ACTIONS)].filter(
      (element) => element.tabIndex < 0 && !element.hasAttribute('disabled'),
    );

    expect(unreachable.map((element) => element.outerHTML.slice(0, 80))).toEqual([]);
  });

  it('puts "Skip to the view" first, so that the keyboard does not walk past every link to reach the view', async () => {
    render(<App api={fakeApi([shopAnswer()]).api} />);
    await screen.findByRole('region', { name: 'View' });

    const first = document.querySelector<HTMLElement>(ACTIONS);

    expect(first).toHaveTextContent('Skip to the view');
  });

  it('moves the focus into the view when "Skip to the view" is pressed', async () => {
    render(<App api={fakeApi([shopAnswer()]).api} />);
    const view = await screen.findByRole('region', { name: 'View' });

    fireEvent.click(screen.getByRole('button', { name: 'Skip to the view' }));

    expect(view).toHaveFocus();
  });

  it('shows where the focus is', () => {
    // jsdom draws no style: the rule is read from the style sheet that ships.
    expect(STYLE).toMatch(/:focus-visible/);
  });

  it('puts the cursor in the search of Features with the key /', async () => {
    window.location.hash = '#/feature/payments';
    render(<App api={fakeApi([shopAnswer()]).api} />);
    await screen.findByRole('searchbox', { name: 'Search Features' });

    fireEvent.keyDown(document.body, { key: '/' });

    expect(screen.getByRole('searchbox', { name: 'Search Features' })).toHaveFocus();
  });
});
