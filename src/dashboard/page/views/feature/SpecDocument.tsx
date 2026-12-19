import { useEffect, useRef, useState } from 'react';
import type { SpecAnswer } from '../../../operations/spec.js';
import type { PageApi } from '../../client.js';
import { drawDiagram } from '../../diagram.js';
import type { DiagramRenderer } from '../../diagram.js';

type State = { state: 'closed' } | { state: 'loading' } | { state: 'read'; answer: SpecAnswer };

/**
 * The Spec as a formatted document, asked for when the person wants to read it. The local program
 * has cleaned the content, so nothing in it runs in the page; Mermaid blocks are drawn here. The
 * Spec is only read: there is nothing to edit.
 */
export function SpecDocument({
  name,
  api,
  renderDiagram = drawDiagram,
}: {
  name: string;
  api: PageApi;
  renderDiagram?: DiagramRenderer;
}) {
  const [shown, setShown] = useState<State>({ state: 'closed' });

  const open = () => {
    setShown({ state: 'loading' });
    api.spec(name).then(
      (answer) => setShown({ state: 'read', answer }),
      (error: unknown) =>
        setShown({
          state: 'read',
          answer: {
            ok: false,
            status: 503,
            error: error instanceof Error ? error.message : String(error),
          },
        }),
    );
  };

  return (
    <div role="group" aria-label="Read the Spec" className="spec-document">
      {shown.state === 'closed' && (
        <button type="button" onClick={open}>
          Read the Spec
        </button>
      )}
      {shown.state === 'loading' && <p role="status">Reading the Spec…</p>}
      {shown.state === 'read' &&
        (shown.answer.ok ? (
          <>
            <p>
              Version {shown.answer.version}.{' '}
              <a href={shown.answer.link}>Open the Spec in the store</a>
            </p>
            <Document name={name} html={shown.answer.html} renderDiagram={renderDiagram} />
          </>
        ) : (
          <p role="alert">{shown.answer.error}</p>
        ))}
    </div>
  );
}

function Document({
  name,
  html,
  renderDiagram,
}: {
  name: string;
  html: string;
  renderDiagram: DiagramRenderer;
}) {
  const container = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = container.current;
    if (root === null) return;
    let current = true;
    for (const code of root.querySelectorAll('pre > code.language-mermaid')) {
      const block = code.parentElement;
      const source = code.textContent ?? '';
      if (block === null) continue;
      renderDiagram(source).then(
        (svg) => {
          if (!current) return;
          const figure = document.createElement('div');
          figure.className = 'diagram';
          figure.innerHTML = svg;
          block.replaceWith(figure);
        },
        () => {
          if (!current) return;
          const note = document.createElement('p');
          note.setAttribute('role', 'note');
          note.textContent = 'This diagram could not be drawn. Its source is shown instead.';
          block.before(note);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [html, renderDiagram]);

  // The html was cleaned by the local program: the Spec of a Feature operation keeps nothing that can run.
  return (
    <article
      ref={container}
      aria-label={`Spec of ${name}`}
      className="spec-text"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
