import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SpecAnswer } from '../../../operations/spec.js';
import { fakeApi, featurePageAnswer } from '../../fixed-snapshots.js';
import { App } from '../../App.js';
import { SpecDocument } from './SpecDocument.js';

const LINK = 'https://example.atlassian.net/wiki/spaces/AF/pages/1/Payments';

const spec = (html: string): SpecAnswer => ({
  ok: true,
  feature: 'payments',
  version: '2',
  link: LINK,
  html,
});

function shown(html: string, renderDiagram = vi.fn(() => Promise.resolve('<svg></svg>'))) {
  const { api, calls } = fakeApi([featurePageAnswer()], { payments: spec(html) });
  render(<SpecDocument name="payments" api={api} renderDiagram={renderDiagram} />);
  return { calls, renderDiagram };
}

const read = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Read the Spec' }));
  return screen.findByRole('article', { name: 'Spec of payments' });
};

describe('reading a Spec in the dashboard', () => {
  it('asks for the Spec only when the person asks to read it', async () => {
    const { calls } = shown('<p>Hello</p>');
    expect(calls).toEqual([]);

    await read();

    expect(calls).toEqual(['spec payments']);
  });

  it('shows the Spec as a document with headings, text, lists, tables and code', async () => {
    shown(
      '<h2>User stories</h2><p>Text</p><ul><li>one</li></ul><table><tbody><tr><td>cell</td></tr></tbody></table><pre><code class="language-ts">let x</code></pre>',
    );
    const document = await read();

    expect(within(document).getByRole('heading', { name: 'User stories' })).toBeInTheDocument();
    expect(within(document).getByRole('listitem')).toHaveTextContent('one');
    expect(within(document).getByRole('cell', { name: 'cell' })).toBeInTheDocument();
    expect(document).toHaveTextContent('let x');
  });

  it('names the version of the Spec and links to it in the store', async () => {
    shown('<p>Hello</p>');
    await read();

    expect(screen.getByText(/Version 2\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Spec in the store' })).toHaveAttribute(
      'href',
      LINK,
    );
  });

  it('hands each Mermaid block to the renderer and replaces it by what the renderer gave', async () => {
    const renderDiagram = vi.fn(() =>
      Promise.resolve('<svg role="img" aria-label="drawn"><text>A to B</text></svg>'),
    );
    shown(
      '<p>Before</p><pre><code class="language-mermaid">flowchart LR\n  A --&gt; B\n</code></pre><pre><code class="language-ts">let x</code></pre>',
      renderDiagram,
    );
    const document = await read();

    await waitFor(() => expect(within(document).getByRole('img', { name: 'drawn' })).toBeVisible());
    expect(renderDiagram).toHaveBeenCalledTimes(1);
    expect(renderDiagram).toHaveBeenCalledWith('flowchart LR\n  A --> B\n');
    expect(document).not.toHaveTextContent('flowchart LR');
    expect(document).toHaveTextContent('let x');
  });

  it('keeps the source of a diagram that cannot be drawn, and says so', async () => {
    const renderDiagram = vi.fn(() => Promise.reject(new Error('Parse error')));
    shown('<pre><code class="language-mermaid">flowchart ???</code></pre>', renderDiagram);
    const document = await read();

    expect(await within(document).findByText(/This diagram could not be drawn/)).toBeVisible();
    expect(document).toHaveTextContent('flowchart ???');
  });

  it('cannot be edited: it holds no field, no form and nothing editable', async () => {
    shown('<p>Hello</p>');
    const document = await read();

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('form, input, textarea, [contenteditable]')).toBeNull();
  });

  it('shows why the Spec could not be read, with the way to the store', async () => {
    const { api } = fakeApi([featurePageAnswer()], {
      payments: { ok: false, status: 404, error: 'The Spec store has no Spec for payments.' },
    });
    render(<SpecDocument name="payments" api={api} />);

    fireEvent.click(screen.getByRole('button', { name: 'Read the Spec' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The Spec store has no Spec for payments.',
    );
  });
});

describe('the Feature page', () => {
  it('offers to read the Spec of the Feature, and draws it in place', async () => {
    window.location.hash = '#/feature/payments';
    const { api } = fakeApi([featurePageAnswer()], {
      payments: spec('<h2>Problem statement</h2>'),
    });
    render(<App api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Read the Spec' }));

    expect(await screen.findByRole('heading', { name: 'Problem statement' })).toBeInTheDocument();
  });
});
