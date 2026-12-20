import { describe, expect, it } from 'vitest';
import type { ProjectRead } from '../../cli/read-project.js';
import type { SpecFacts, Sources } from '../../core/index.js';
import { specOperation } from './spec.js';

const LINK = 'https://example.atlassian.net/wiki/spaces/AF/pages/1/Payments';

function specFacts(text: string, extra: Partial<SpecFacts> = {}): SpecFacts {
  return {
    feature: 'payments',
    text,
    version: '4',
    editedAt: '2026-12-05T10:00:00Z',
    editedBy: { name: 'Ana Pop', account: 'ana' },
    link: LINK,
    ...extra,
  };
}

function readOf(specs: SpecFacts[]): () => Promise<ProjectRead> {
  return () =>
    Promise.resolve({
      ok: true,
      configuration: {},
      sources: { specStore: { specs } } as unknown as Sources,
      warnings: [],
      configurationProblems: [],
    });
}

async function html(text: string): Promise<string> {
  const answer = await specOperation({ read: readOf([specFacts(text)]), name: 'payments' });
  if (!answer.ok) throw new Error(answer.error);
  return answer.html;
}

describe('the Spec of a Feature operation', () => {
  it('gives the version and the link of the Spec with its content as a document', async () => {
    const answer = await specOperation({
      read: readOf([specFacts('## User stories\n\n1. S1: As a payer, I want to pay.')]),
      name: 'payments',
    });

    expect(answer).toMatchObject({ ok: true, feature: 'payments', version: '4', link: LINK });
    expect(answer.ok && answer.html).toBe(
      '<h2>User stories</h2>\n<ol>\n<li>S1: As a payer, I want to pay.</li>\n</ol>\n',
    );
  });

  it('shows headings, lists, tables and code', async () => {
    const out = await html(
      '# Title\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```',
    );
    expect(out).toContain('<h1>Title</h1>');
    expect(out).toContain('<ul>');
    expect(out).toContain('<table>');
    expect(out).toContain('<td>2</td>');
    expect(out).toContain('<pre><code class="language-ts">const x = 1;');
  });

  it('keeps a Mermaid block as code marked mermaid, for the page to draw', async () => {
    expect(await html('```mermaid\nflowchart LR\n  A --> B\n```')).toContain(
      '<pre><code class="language-mermaid">flowchart LR\n  A --&gt; B\n</code></pre>',
    );
  });

  it.each([
    ['a script', 'Hello\n\n<script>alert(1)</script>\n\nworld', 'alert(1)'],
    [
      'a script in a paragraph',
      'a <script src="http://evil.example/x.js"></script> b',
      'evil.example',
    ],
    ['an event handler', '<img src="x" onerror="alert(1)">', 'onerror'],
    ['a javascript link', '[click](javascript:alert(1))', 'javascript:'],
    ['an iframe', '<iframe src="http://evil.example"></iframe>', 'iframe'],
    [
      'a style that loads',
      '<p style="background:url(http://evil.example/x)">x</p>',
      'evil.example',
    ],
    ['an image from outside', '![x](http://evil.example/x.png)', 'evil.example'],
  ])(
    'removes %s, so that nothing in a Spec can run in the page',
    async (_name, text, forbidden) => {
      const out = await html(text);
      expect(out).not.toContain(forbidden);
      expect(out).not.toMatch(/<script|<iframe|\son\w+=/i);
    },
  );

  it('keeps the links that open in the store, and makes them open without a referrer', async () => {
    expect(await html('[Jira](https://example.atlassian.net/browse/AF-1)')).toBe(
      '<p><a href="https://example.atlassian.net/browse/AF-1" rel="noopener noreferrer" target="_blank">Jira</a></p>\n',
    );
  });

  it('replaces an embedded macro of Confluence by a link that opens the Spec in the store', async () => {
    const out = await html('Before\n\n[[macro:jira-issues]]\n\nAfter');
    expect(out).toContain(
      `<a href="${LINK}" rel="noopener noreferrer" target="_blank">Open the jira-issues macro in the store</a>`,
    );
    expect(out).not.toContain('[[macro');
  });

  it('says that the Feature has no Spec, or that the project has no such Feature', async () => {
    expect(await specOperation({ read: readOf([]), name: 'payments' })).toEqual({
      ok: false,
      status: 404,
      error: 'The Spec store has no Spec for the Feature payments.',
    });
  });

  it('says what is wrong when the project could not be read', async () => {
    const answer = await specOperation({
      read: () => Promise.resolve({ ok: false, lines: ['Sign in first.'] }),
      name: 'payments',
    });
    expect(answer).toEqual({ ok: false, status: 503, error: 'Sign in first.' });
  });
});
