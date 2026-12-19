import { describe, expect, it } from 'vitest';
import { registerRepositorySpecSource } from '../stores/index.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

const FILES: Record<string, string> = {
  'docs/agents/issue-tracker.md': `---
tracker:
  kind: jira
  site: example.atlassian.net
  project: SHOP
spec-store:
  kind: repository-files
  folder: docs/specs
code:
  git-host: github
  repository: acme/shop
  default-branch: main
---
`,
  'docs/agents/triage-labels.md': `---
ticket-statuses:
  needs-triage: Draft
  needs-info: Needs info
  ready-for-agent: Ready for agent
  ready-for-human: Ready for human
  wontfix: Won't do
  in-build: In build
  in-review: In review
  done: Done
---
`,
  'docs/agents/agent-factory.md': `---
spec-approvers:
  - name: Bo Ionescu
    tracker-account: bo-ionescu
breakdown-approvers:
  - name: Bo Ionescu
    tracker-account: bo-ionescu
ticket-movers:
  - name: Bo Ionescu
    tracker-account: bo-ionescu
---
`,
};

/** A clone in which the Spec of `checkout` was merged at commit aaa and edited at commit bbb. */
const git = async (args: string[]): Promise<string> => {
  const [command] = args;
  if (command === 'ls-tree') return 'docs/specs/checkout.md\0';
  if (command === 'show') return 'Feature: checkout\n';
  if (command === 'log' && args.includes('aaa')) return 'aaa\n';
  if (command === 'log') return 'bbb\u001fDan Marin\u001f2026-12-08T15:00:00+02:00\n';
  return '';
};

const answers: Record<string, unknown> = {
  '/repos/acme/shop/pulls?state=open&per_page=100&page=1': [],
  '/repos/acme/shop/pulls?state=closed&per_page=100&page=1': [
    {
      number: 21,
      html_url: 'https://github.com/acme/shop/pull/21',
      merged_at: '2026-12-06T11:00:00Z',
      merge_commit_sha: 'aaa',
    },
  ],
  '/repos/acme/shop/pulls/21/files?per_page=100&page=1': [{ filename: 'docs/specs/checkout.md' }],
  '/repos/acme/shop/pulls/21/reviews?per_page=100&page=1': [
    { user: { login: 'bo-ionescu' }, state: 'APPROVED' },
  ],
  '/repos/acme/shop/commits/bbb': { author: { login: 'dan-marin' } },
};

async function status(environment: Record<string, string>) {
  const sources = createSourceRegistry();
  registerRepositorySpecSource(sources, {
    fetch: async (url) => {
      const body = answers[url.replace('https://api.github.com', '')];
      return { status: body === undefined ? 404 : 200, json: async () => body };
    },
    environment,
    git,
    loginToken: async () => undefined,
  });
  sources.register('tracker', 'jira', () => ({
    facts: {
      tracker: {
        features: [
          {
            record: 'Feature: checkout',
            title: 'Checkout',
            dropped: false,
            link: 'https://example.atlassian.net/browse/SHOP-1',
          },
        ],
        tickets: [],
        questions: [],
      },
    },
  }));
  sources.register('code', 'github', () => ({ facts: {} }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runAsync(
    ['status', 'checkout'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile: (path) => FILES[path], sources },
  );
  return { exitCode, text: [...printed, ...errors].join('\n') };
}

describe('agent-factory status with the Specs in repository files and recorded answers', () => {
  it('shows that the Spec was approved by the reviewer of the merged pull request and edited since', async () => {
    const { text } = await status({ GH_TOKEN: 'tok-1' });

    expect(text).toContain(
      'Spec: version aaa approved by bo-ionescu on 2026-12-06 at 11:00 UTC, edited since',
    );
  });

  it('reports the Spec store as unreadable, naming the missing credential, when there is none', async () => {
    const { text } = await status({});

    expect(text).toContain('GH_TOKEN');
  });
});
